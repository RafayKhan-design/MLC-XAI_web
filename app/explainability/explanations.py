"""
Run-time explanations for the XAI heatmaps.

Nothing here is a pre-written interpretation. For every heatmap the code
measures what the map actually shows (where the attribution sits, how much
of the image it covers, how many separate spots, the colour and amount of
detail under the hot area, evidence against the class, how far it agrees
with the other methods). Then:

  1. a plain-language description is assembled from those numbers
     straight away (no network needed), and
  2. once all heatmaps for an image are done, a vision model on Groq gets
     ONE mosaic image: per method, a zoomed crop of its hot area with
     everything else blacked out, numbered. It only says what is visible in
     each tile (about 1.3k tokens). It is not told the predicted class or the
     methods, so it describes what it sees, not what the class suggests.
  3. ONE text request (about 1k tokens) then writes each method's
     explanation from the measurements plus what was seen in its tile.
     Measurements alone cannot tell e.g. brown river water from sand, so the
     tile descriptions are what make the object names right. If the vision
     step fails, the text request describes only colour and detail (no
     object names); without a key, step 1's text stays.

Environment variables:
  GROQ_API_KEY          required for steps 2 and 3
  GROQ_VISION_MODEL     default: qwen/qwen3.8-27b (empty string = no vision)
  GROQ_MODEL            text model, default: meta-models/muse-spark-open
  GROQ_FALLBACK_MODEL   tried if GROQ_MODEL fails; default openai/gpt-oss-120b
                        (set to an empty string to disable)
"""

import base64
import json
import logging
import os
import re
import time
import urllib.error
import urllib.request

import cv2
import numpy as np

logger = logging.getLogger(__name__)

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
DEFAULT_MODEL = "meta-models/muse-spark-open"
DEFAULT_FALLBACK_MODEL = "openai/gpt-oss-120b"
DEFAULT_VISION_MODEL = "qwen/qwen3.8-27b"
VISION_TILE_PX = 160
MAX_RATE_LIMIT_WAIT = 30   # seconds; longer waits fall back to text-only
LLM_TIMEOUT_SECONDS = 25


# What each technique computes. This describes the method, not the image,
# and is also what tells the LLM how to read each method's measurements.
METHODS = {
    "saliency": {
        "title": "Saliency Map",
        "what_it_does": "Gradient size per pixel: where a small change in the image would change the score most.",
    },
    "gradient_input": {
        "title": "Gradient × Input",
        "what_it_does": "Gradient multiplied by the pixel values: pixels that are both sensitive and strongly present.",
    },
    "deeplift": {
        "title": "DeepLIFT",
        "what_it_does": "Contribution of each pixel compared with a blurred reference image (fine detail vs. smooth background).",
    },
    "integrated_gradients": {
        "title": "Integrated Gradients",
        "what_it_does": "Gradients summed along a path from a black image to this image: total contribution per pixel.",
    },
    "smoothgrad": {
        "title": "SmoothGrad",
        "what_it_does": "Saliency averaged over noisy copies of the image: areas that stay important under noise.",
    },
    "shap": {
        "title": "SHAP",
        "what_it_does": "Signed attribution: red pushes towards the predicted class, blue pushes against it.",
    },
    "score_cam": {
        "title": "Score-CAM",
        "what_it_does": "Masks the image with deep feature maps and weights each by how much it keeps the class score.",
    },
    "occlusion": {
        "title": "Occlusion",
        "what_it_does": "Covers one patch at a time and measures how much the confidence drops.",
    },
    "lime": {
        "title": "LIME",
        "what_it_does": "Splits the image into regions and fits a simple model of which regions support or oppose the class.",
    },
}

_GRID = [
    ["top-left", "top", "top-right"],
    ["left", "centre", "right"],
    ["bottom-left", "bottom", "bottom-right"],
]


# ============================================================
# Measuring a heatmap
# ============================================================

def _colour_name(rgb):
    """Name an RGB colour from its hue / saturation / brightness."""
    px = np.uint8([[np.clip(rgb, 0, 255)]])
    h, s, v = (int(x) for x in cv2.cvtColor(px, cv2.COLOR_RGB2HSV)[0, 0])
    if v < 45:
        return "very dark"
    if s < 40:
        if v > 200:
            return "bright white"
        return "grey" if v > 110 else "dark grey"
    if h < 8 or h >= 165:
        base = "red"
    elif h < 22:
        base = "brown" if v < 170 else "orange"
    elif h < 34:
        base = "olive" if v < 140 else "yellow/sandy"
    elif h < 85:
        base = "green"
    elif h < 100:
        base = "teal"
    elif h < 130:
        base = "blue"
    else:
        base = "purple"
    if s < 90 and base not in ("brown", "olive"):
        base = "muted " + base
    if v < 100:
        base = "dark " + base
    elif v > 215 and s < 120:
        base = "light " + base
    return base


def _region_shares(weights):
    """Share of the total attribution that falls in each 3x3 grid cell."""
    h, w = weights.shape
    total = float(weights.sum()) + 1e-8
    ys = np.linspace(0, h, 4).astype(int)
    xs = np.linspace(0, w, 4).astype(int)
    shares = []
    for r in range(3):
        for c in range(3):
            part = weights[ys[r]:ys[r + 1], xs[c]:xs[c + 1]].sum()
            shares.append((_GRID[r][c], round(100 * float(part) / total)))
    return sorted(shares, key=lambda x: -x[1])


def image_profile(orig_np):
    """Measurements of the whole image, used as a reference."""
    gray = cv2.cvtColor(orig_np, cv2.COLOR_RGB2GRAY).astype(np.float32)
    # Detail = local gradient strength (Sobel). Unlike a hard edge detector it
    # still registers the soft edges of small, blurry satellite images.
    detail = np.hypot(cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3),
                      cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3))
    return {
        "brightness": float(gray.mean()),
        "colour": _colour_name(orig_np.reshape(-1, 3).mean(0)),
        "detail": detail,
        "detail_mean": float(detail.mean()),
    }


def measure_map(raw, orig_np, profile):
    """
    Measure one heatmap. Returns a dict of plain numbers / words, or None
    if the method failed or produced an empty map.
    """
    if not raw or raw.get("map") is None:
        return None

    h, w = orig_np.shape[:2]
    attr = raw["map"]
    if attr.shape != (h, w):
        attr = cv2.resize(attr, (w, h), interpolation=cv2.INTER_LINEAR)

    pos = np.clip(attr, 0, None)
    neg = np.clip(-attr, 0, None) if raw.get("signed") else None
    if pos.max() <= 1e-6:
        return None
    # Gradient maps are speckled at pixel level; measure at region level.
    pos = cv2.GaussianBlur(pos / pos.max(), (0, 0), sigmaX=max(1.0, 0.03 * w))
    pos = pos / (pos.max() + 1e-8)

    # Hot area: at least halfway from the map's typical level to its peak.
    # (A fixed 0.5 cut marks almost everything on maps with a high baseline.)
    typical = float(np.median(pos))
    focus = pos >= typical + 0.5 * (1.0 - typical)
    total = float(pos.sum()) + 1e-8

    # How concentrated: share of all attribution in the top 10% of pixels
    flat = np.sort(pos.ravel())[::-1]
    top10 = float(flat[: max(1, flat.size // 10)].sum()) / total

    # Separate hot spots (ignore specks under 1% of the image)
    n, _, stats, _ = cv2.connectedComponentsWithStats(focus.astype(np.uint8), 8)
    spots = int(sum(1 for i in range(1, n) if stats[i, cv2.CC_STAT_AREA] >= 0.005 * h * w))

    # What the hot area looks like
    wts = (pos * focus)[..., None]
    focus_rgb = (orig_np.astype(np.float32) * wts).sum((0, 1)) / (wts.sum() + 1e-8)
    gray_img = cv2.cvtColor(orig_np, cv2.COLOR_RGB2GRAY).astype(np.float32)
    bright_focus = float(gray_img[focus].mean()) if focus.any() else profile["brightness"]
    detail_focus = float(profile["detail"][focus].mean()) if focus.any() else 0.0
    edge_ratio = detail_focus / (profile["detail_mean"] + 1e-6)

    m = {
        # Where the highlighted (hot) area is, not the faint background
        "regions": _region_shares(pos * focus)[:2],
        "coverage_pct": max(1, round(100 * float(focus.mean()))),
        "spots": max(spots, 1),
        "concentration": round(top10, 2),
        "focus_colour": _colour_name(focus_rgb),
        "edge_ratio": round(edge_ratio, 1),
        "brightness_diff": round(bright_focus - profile["brightness"]),
        "layout": _layout(pos),
        "hot_mask": focus,
    }

    if neg is not None and neg.max() > 1e-6:
        raw_pos = np.clip(attr, 0, None).sum()
        m["against_pct"] = round(100 * float(neg.sum()) / (float(raw_pos + neg.sum()) + 1e-8))
        m["against_region"] = _region_shares(neg)[0][0]

    for key in ("baseline_confidence", "largest_drop", "patch_px",
                "regions_for", "regions_against"):
        if key in raw:
            m[key] = raw[key]
    return m


def _layout(weights, cells=6):
    """Attribution share per cell of a coarse cells x cells grid (sums to 1)."""
    small = cv2.resize(weights, (cells, cells), interpolation=cv2.INTER_AREA)
    return small / (small.sum() + 1e-8)


def add_agreement(measurements):
    """
    Compare where each method puts its attribution with the average layout
    of all methods (histogram overlap on a coarse grid, 0-100%).
    Adds 'agreement_pct' to each measurement and returns the grid regions
    of the shared focus.
    """
    valid = [m for m in measurements.values() if m]
    if len(valid) < 2:
        return []
    consensus = np.mean([m["layout"] for m in valid], axis=0)
    for m in valid:
        m["agreement_pct"] = round(100 * float(np.minimum(m["layout"], consensus).sum()))
    big = cv2.resize(consensus.astype(np.float32), (90, 90), interpolation=cv2.INTER_NEAREST)
    return [r for r, s in _region_shares(big)[:2] if s >= 15]


# ============================================================
# Text assembled from the measurements (instant, no LLM)
# ============================================================

def _scene(class_name):
    scene = str(class_name or "the predicted scene").replace("_", " ").strip()
    return scene.lower() if scene != "the predicted scene" else scene


def _detail_word(ratio):
    """Detail of the highlighted area compared with the whole image."""
    if ratio >= 1.8:
        return "much more detailed than the rest of the image"
    if ratio >= 1.25:
        return "more detailed than the rest of the image"
    if ratio <= 0.55:
        return "much smoother than the rest of the image"
    if ratio <= 0.8:
        return "smoother than the rest of the image"
    return "about as detailed as the rest of the image"


def _detail_phrase(edge_ratio):
    return ", " + _detail_word(edge_ratio)


def _number_of_regions(count):
    if count == 1:
        return "one region"
    return f"{count} regions"


def measured_text(key, m, class_name):
    """Describe one heatmap using only its measurements."""
    if not m:
        return "This method could not produce a usable heatmap for this image."
    scene = _scene(class_name)
    (r1, s1), (r2, s2) = m["regions"]
    where = f"the {r1} region ({s1}% of the highlighted area)"
    if s2 >= 15:
        where += f" and the {r2} region ({s2}%)"
    spread = ("one compact spot" if m["spots"] == 1
              else f"{m['spots']} separate regions")
    parts = [
        f"The strongest attribution is concentrated in {where}. "
        f"It covers {m['coverage_pct']}% of the image and appears in {spread}. "
        f"The highlighted area is mostly {m['focus_colour']}"
        f"{_detail_phrase(m['edge_ratio'])}."
    ]
    if "largest_drop" in m:
        after = max(m["baseline_confidence"] - m["largest_drop"], 0)
        parts.append(
            f"Covering the most important {m['patch_px']}-pixel patch lowers "
            f"{scene} confidence from {m['baseline_confidence']:.1f}% "
            f"to {after:.1f}%."
        )
    if m.get("against_pct", 0) >= 20:
        parts.append(
            f"About {m['against_pct']}% of the evidence points against the "
            f"{scene} classification, mainly in the {m['against_region']} region."
        )
    if "regions_for" in m:
        regions_for = _number_of_regions(m["regions_for"])
        regions_against = _number_of_regions(m["regions_against"])
        parts.append(
            f"{regions_for.capitalize()} support the {scene} classification, "
            f"while {regions_against} oppose it."
        )
    if "agreement_pct" in m:
        parts.append(
            f"Its layout overlaps {m['agreement_pct']}% with the average "
            f"across all methods."
        )
    return " ".join(parts)


def measured_summary(measurements, shared_regions, class_name):
    valid = [m for m in measurements.values() if m]
    if not valid:
        return ""
    scene = _scene(class_name)
    avg = round(np.mean([m.get("agreement_pct", 0) for m in valid]))
    where = " and ".join(f"the {r}" for r in shared_regions) or "no single area"
    level = "strongly" if avg >= 75 else "partly" if avg >= 55 else "weakly"
    return (
        f"Across {len(valid)} methods, the shared focus for the {scene} "
        f"classification is {where}. The methods agree {level}, with an "
        f"average overlap of {avg}%."
    )


def initial_explanation(key, m, class_name):
    """Explanation sent together with each heatmap as soon as it is ready."""
    info = METHODS.get(key, {"title": key.replace("_", " ").title(), "what_it_does": ""})
    return {
        "title": info["title"],
        "what_it_does": info["what_it_does"],
        "interpretation": measured_text(key, m, class_name),
        "source": "measured",
    }


# ============================================================
# LLM step (one compact, text-only request per image)
# ============================================================

def _brightness_word(m):
    d = m.get("brightness_diff", 0)
    if d >= 25:
        return "much brighter than the rest of the image"
    if d >= 10:
        return "brighter than the rest of the image"
    if d <= -25:
        return "much darker than the rest of the image"
    if d <= -10:
        return "darker than the rest of the image"
    return "about as bright as the rest of the image"


def _agreement_word(pct):
    if pct >= 75:
        return "agrees with most other methods"
    if pct >= 55:
        return "partly agrees with the other methods"
    return "looks at different places than most other methods"


def _facts_line(key, m, class_name=None, seen=None):
    """Compact one-line encoding of a measurement, mostly in words, so the
    model has nothing to copy but plain facts."""
    if not m:
        return f"{key}: failed"
    regs = " and ".join(f"{r} ({s}% of hot area)" for r, s in m["regions"] if s >= 15)         or m["regions"][0][0]
    spread = "one compact spot" if m["spots"] == 1 else f"{m['spots']} separate spots"
    bits = [
        f"hot area in {regs}",
        f"covers {m['coverage_pct']}% of image as {spread}",
    ]
    if not seen:
        # Without the vision description, colour/detail/brightness are all
        # there is to describe. With it they only invite contradictions.
        bits += [f"colour {m['focus_colour']}", _detail_word(m['edge_ratio']),
                 _brightness_word(m)]
    if "agreement_pct" in m:
        bits.append(_agreement_word(m["agreement_pct"]))
    if m.get("against_pct", 0) >= 20:
        bits.append(f"{m['against_pct']}% of evidence against the class, mostly {m['against_region']}")
    if "largest_drop" in m:
        drop = m["largest_drop"]
        effect = ("barely changed" if drop < 5 else "dropped a little" if drop < 20
                  else "dropped sharply")
        bits.append(f"covering the hottest patch: confidence {effect} "
                    f"({m['baseline_confidence']}% to "
                    f"{max(m['baseline_confidence'] - drop, 0):.0f}%)")
    if "regions_for" in m:
        bits.append(f"{m['regions_for']} regions support the class, {m['regions_against']} oppose it")
    if seen:
        bits.append(f"VISIBLE in the hot area: {seen}")
    return f"{key}: " + "; ".join(bits)


_SEEN_RULES = (
    "Each method also has a 'VISIBLE' fact: what a vision model saw in that "
    "method's hot area. Say what the hot area is based on it; you may name "
    "it in terms of the predicted class when it clearly fits (e.g. a white "
    "steel lattice in a transmission-tower scene = the tower's steel frame; "
    "pale strip in a beach scene = the sand), but never contradict it. "
)
_NO_SEEN_RULES = (
    "Describe the hot area's colour, detail and brightness. The image itself "
    "is not available, so do NOT say what object it is "
    "(no water, trees, roofs, tracks, etc.): the same colour can be "
    "different things in different images. "
)


_SYSTEM_PROMPT = (
    "You explain XAI heatmaps from a remote-sensing (aerial image) scene "
    "classifier to non-experts. You receive measured facts about each heatmap, "
    "not the images. Rules: use ONLY the given facts; never add claims about "
    "confidence, certainty or anything not listed; do not copy labels, headings "
    "or technical terms (pixels, gradients, attribution); and avoid bracketed "
    "numbers. For each method write 1-2 fluent plain-language sentences "
    "(maximum 35 words): state the strongest region, what is visible there, "
    "and any measured evidence. {seen_rules}Never contradict the given facts "
    "or use vague words such as 'feature' or 'pattern'. Mention disagreement "
    "with other methods or evidence against the predicted class only when the "
    "facts explicitly state it. Write 'summary' as 1-2 clear sentences about "
    "where the methods agree or differ; call an area shared only if the facts "
    "support it across the methods. Reply with JSON only: "
    "{\"summary\": str, \"<method>\": str, ...}."
)


def _post_groq(body, api_key):
    """POST a chat request to Groq and return the reply parsed as JSON.
    On a short rate limit (HTTP 429) waits once and retries."""
    req_body = json.dumps(body).encode("utf-8")
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "User-Agent": "mlrsnet-xai/1.0",
    }
    for attempt in (1, 2):
        req = urllib.request.Request(GROQ_URL, data=req_body, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=LLM_TIMEOUT_SECONDS) as resp:
                data = json.load(resp)
            break
        except urllib.error.HTTPError as e:
            if e.code != 429 or attempt == 2:
                raise
            detail = e.read().decode("utf-8", "replace")
            wait = re.search(r"try again in ([0-9.]+)s", detail)
            wait = float(wait.group(1)) if wait else MAX_RATE_LIMIT_WAIT + 1
            if wait > MAX_RATE_LIMIT_WAIT:
                raise
            logger.info("[XAI-LLM] rate limited, retrying in %.1fs", wait)
            time.sleep(wait + 0.5)
    text = data["choices"][0]["message"].get("content") or ""
    match = re.search(r"\{.*\}", text, re.S)
    if not match:
        raise ValueError("model reply contained no JSON")
    usage = data.get("usage", {})
    logger.info("[XAI-LLM] %s used %s tokens", body["model"], usage.get("total_tokens"))
    return json.loads(match.group(0))


def _method_texts(reply, keys, tile_numbers=None):
    """Pick the per-method texts out of a model reply. Also accepts keys that
    name the tile ("2", "tile 2") or contain the method name, and the
    occasional '"<method>": "saliency: ..."' slip."""
    by_number = {str(n): k for k, n in (tile_numbers or {}).items()}
    out = {}
    for k, v in reply.items():
        if not v or k == "summary":
            continue
        v = str(v).strip()
        kl = str(k).lower()
        if k in keys:
            out[k] = v
            continue
        named = [key for key in keys if key in kl]
        num = re.search(r"\d+", kl)
        if len(named) == 1:
            out.setdefault(named[0], v)
        elif num and num.group(0) in by_number:
            out.setdefault(by_number[num.group(0)], v)
        else:
            for key in keys:
                if v.lower().startswith(key + ":"):
                    out.setdefault(key, v[len(key) + 1:].strip())
    return out


def _call_groq(model, user_msg, api_key, system_prompt):
    body = {
        "model": model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_msg},
        ],
        "temperature": 0.3,
        "max_completion_tokens": 1200,
    }
    if model.startswith("openai/gpt-oss"):
        body["reasoning_effort"] = "low"   # fewer hidden reasoning tokens
    return _post_groq(body, api_key)


# ============================================================
# Vision step (one request per image, small image + measurements)
# ============================================================

_VISION_PROMPT = (
    "This mosaic has numbered tiles. Each tile is a zoomed crop of an aerial "
    "photo; black parts are masked out. For each tile, say in at most 15 words "
    "what is visible in its non-black part. Name the most likely real thing "
    "(e.g. tree crowns, brown river water, sand, surf, white round tanks, a "
    "steel lattice tower, roofs, road, grass, a pond); only if it truly cannot "
    "be told, give colour and texture. Reply with JSON only: "
    "{\"1\": str, \"2\": str, ...}."
)


def _hot_area_tile(image, mask, number):
    """Zoomed crop of the largest hot spot, everything outside it black,
    with the tile number in the corner."""
    h, w = mask.shape
    n, labels, stats, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8), 8)
    if n > 1:
        biggest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        ys, xs = np.nonzero(labels == biggest)
    else:
        ys, xs = np.nonzero(mask)
    if ys.size == 0:
        ys, xs = np.array([0, h - 1]), np.array([0, w - 1])
    cy, cx = (ys.min() + ys.max()) // 2, (xs.min() + xs.max()) // 2
    half = max(20, max(ys.max() - ys.min(), xs.max() - xs.min()) // 2 + 6)
    y0, y1 = max(0, cy - half), min(h, cy + half)
    x0, x1 = max(0, cx - half), min(w, cx + half)
    lit = np.where(mask[..., None], image, 0).astype(np.uint8)
    tile = cv2.resize(lit[y0:y1, x0:x1], (VISION_TILE_PX, VISION_TILE_PX),
                      interpolation=cv2.INTER_CUBIC)
    cv2.rectangle(tile, (0, 0), (20, 16), (0, 0, 0), -1)
    cv2.putText(tile, str(number), (5, 13), cv2.FONT_HERSHEY_SIMPLEX, 0.45,
                (255, 255, 0), 1, cv2.LINE_AA)
    return tile


def _hot_area_mosaic_b64(image, measurements):
    """One JPEG mosaic of every method's hot-area tile (3 per row).
    Returns (base64 jpeg, {method: tile number})."""
    image = np.asarray(image, dtype=np.uint8)
    tiles, numbers = [], {}
    for key, m in measurements.items():
        if not m or m.get("hot_mask") is None:
            continue
        mask = m["hot_mask"]
        if mask.shape != image.shape[:2]:
            mask = cv2.resize(mask.astype(np.uint8), image.shape[1::-1],
                              interpolation=cv2.INTER_NEAREST) > 0
        numbers[key] = len(tiles) + 1
        tiles.append(_hot_area_tile(image, mask, numbers[key]))
    if not tiles:
        raise ValueError("no hot areas to show")
    while len(tiles) % 3:
        tiles.append(np.zeros_like(tiles[0]))
    mosaic = np.vstack([np.hstack(tiles[i:i + 3]) for i in range(0, len(tiles), 3)])
    ok, buf = cv2.imencode(".jpg", cv2.cvtColor(mosaic, cv2.COLOR_RGB2BGR),
                           [cv2.IMWRITE_JPEG_QUALITY, 80])
    if not ok:
        raise RuntimeError("JPEG encode failed")
    return base64.b64encode(buf.tobytes()).decode(), numbers


def vision_tile_descriptions(image, measurements):
    """
    One vision request per image: returns {method: what is visible in its hot
    area} or None (no key, vision disabled, or the request failed).
    """
    api_key = os.environ.get("GROQ_API_KEY", "").strip()
    model = os.environ.get("GROQ_VISION_MODEL", DEFAULT_VISION_MODEL).strip()
    if not api_key or not model or image is None:
        return None
    try:
        mosaic_b64, numbers = _hot_area_mosaic_b64(image, measurements)
    except Exception as e:
        logger.warning("[XAI-LLM] could not build hot-area mosaic: %s", e)
        return None
    body = {
        "model": model,
        "temperature": 0.1,
        "max_completion_tokens": 600,
        "messages": [{"role": "user", "content": [
            {"type": "text", "text": _VISION_PROMPT},
            {"type": "image_url", "image_url": {
                "url": "data:image/jpeg;base64," + mosaic_b64}},
        ]}],
    }
    try:
        reply = _post_groq(body, api_key)
    except urllib.error.HTTPError as e:
        logger.warning("[XAI-LLM] vision %s failed: HTTP %s %s", model, e.code,
                       e.read()[:200].decode("utf-8", "replace"))
        return None
    except Exception as e:
        logger.warning("[XAI-LLM] vision %s failed: %s", model, e)
        return None
    seen = {}
    for key, n in numbers.items():
        text = reply.get(str(n)) or reply.get(f"tile {n}") or reply.get(n)
        if text:
            seen[key] = str(text).strip()
    return {"model": model, "seen": seen} if seen else None


def llm_explanations(measurements, shared_regions, class_name, confidence, seen=None):
    """
    Ask the LLM for the final explanations of all heatmaps of one image.
    Returns {"model": str, "summary": str, "methods": {key: text}} or None.
    """
    api_key = os.environ.get("GROQ_API_KEY", "").strip()
    if not api_key:
        return None

    lines = [
        f"class: {_scene(class_name)}, confidence {confidence}%",
        f"area favoured on average (NOT by every method): {', '.join(shared_regions) or 'none'}",
        "methods (what they compute):",
    ]
    lines += [f"- {k}: {METHODS[k]['what_it_does']}" for k in measurements if k in METHODS]
    lines.append("measurements:")
    seen = seen or {}
    lines += [_facts_line(k, m, class_name, seen.get(k)) for k, m in measurements.items()]
    prompt = _SYSTEM_PROMPT.replace("{seen_rules}", _SEEN_RULES if seen else _NO_SEEN_RULES)
    user_msg = "\n".join(lines)

    models = [os.environ.get("GROQ_MODEL") or DEFAULT_MODEL]
    fallback = os.environ.get("GROQ_FALLBACK_MODEL", DEFAULT_FALLBACK_MODEL).strip()
    if fallback and fallback not in models:
        models.append(fallback)

    for model in models:
        try:
            reply = _call_groq(model, user_msg, api_key, prompt)
        except urllib.error.HTTPError as e:
            detail = e.read()[:200].decode("utf-8", "replace")
            logger.warning("[XAI-LLM] %s failed: HTTP %s %s", model, e.code, detail)
            continue
        except Exception as e:
            logger.warning("[XAI-LLM] %s failed: %s", model, e)
            continue
        methods = _method_texts(reply, list(measurements))
        if methods:
            return {
                "model": model,
                "summary": str(reply.get("summary", "")).strip(),
                "methods": methods,
            }
    return None


def final_explanations(measurements, class_name, confidence, image=None):
    """
    Explanations for all heatmaps of one image, sent after the last one.
    image: the RGB image (numpy array) the heatmaps were computed on.
    Order: vision model (sees the image) -> text model -> measured text.
    """
    shared = add_agreement(measurements)
    measured = {k: measured_text(k, m, class_name) for k, m in measurements.items()}
    vision = vision_tile_descriptions(image, measurements)
    seen = vision["seen"] if vision else None
    result = llm_explanations(measurements, shared, class_name, confidence, seen)
    source = "ai-vision" if seen else "ai"
    if result and seen:
        result["model"] = f"{vision['model']} + {result['model']}"
    if not result and seen:
        # text model unavailable: measured text plus what was seen
        result = {"model": vision["model"], "summary": "",
                  "methods": {k: f"{measured[k]} It shows: {v}." for k, v in seen.items()}}
    if result:
        # keep measured text for any method the model skipped
        result["methods"] = {**measured, **result["methods"]}
        result["source"] = source
        result["summary"] = result["summary"] or measured_summary(measurements, shared, class_name)
        return result
    return {
        "source": "measured",
        "model": None,
        "summary": measured_summary(measurements, shared, class_name),
        "methods": measured,
    }
