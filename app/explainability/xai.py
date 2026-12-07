"""
XAI — Fixed Implementation
Bugs fixed:
  1. F.relu(grad) removed before gradient averaging (standard GradCAM formula)
  2. focus_pct reduced from 72 → 40 so map isn't clipped to nothing
  3. Multi-layer fusion restricted to primary layer only (backbone.8)
  4. Detail gating in _fuse_cams replaced with simple weighted blend
  5. alpha reduced from 0.74 → 0.55 so original image stays visible

Visual style:
  Grad-CAM    : JET heatmap, smooth blue→cyan→yellow→red,
                full-image coverage, strong overlay on original
  Grad-CAM++  : Same JET style, sharper localization
  LIME        : Dark-dimmed background, top-K positive superpixels
                colored by weight (warm colormap), white boundaries
  SHAP        : Original image base, clean red(+)/blue(-) attribution spots
"""

import base64, os, time, contextlib, logging, threading
import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image
import cv2

logger = logging.getLogger(__name__)

if torch.get_num_threads() < 4:
    torch.set_num_threads(min(8, os.cpu_count() or 4))

_IMAGENET_MEAN = [0.485, 0.456, 0.406]
_IMAGENET_STD  = [0.229, 0.224, 0.225]

# CPU profile — fastest-first, quality vs speed balanced
CPU_LIME_SEGMENTS         = 12   # very few superpixels → fastest segmentation
CPU_LIME_SAMPLES          = 35   # absolute minimum for coherent LIME map
CPU_LIME_FEATURES         = 6    # top-K superpixels to highlight
CPU_IG_STEPS              = 8    # integrated-gradient steps (was 32, then 12)
CPU_IG_SMOOTH_SAMPLES     = 1    # no smooth averaging on CPU
CPU_IG_NOISE_SIGMA        = 0.045
CPU_SCORECAM_MAX_CHANNELS = 6    # 6 model calls instead of 24
CPU_OCC_PATCH_SIZE        = 64   # very large patch → fewest possible windows
CPU_OCC_STRIDE            = 56   # even bigger stride


# ─────────────────────────────────────────────
# Raw attribution maps
# Each compute_* function records the 2-D map it drew (before colouring)
# so the explanation step can measure what the heatmap actually shows.
# Thread-local because several users can stream at the same time.
# ─────────────────────────────────────────────
_RAW = threading.local()


def _record_map(attr_map, signed=False, **extra):
    _RAW.value = {
        "map": np.asarray(attr_map, dtype=np.float32).copy(),
        "signed": signed,
        **extra,
    }


def _take_map():
    value = getattr(_RAW, "value", None)
    _RAW.value = None
    return value


# ─────────────────────────────────────────────
# Suppress noisy library output
# ─────────────────────────────────────────────
@contextlib.contextmanager
def _suppress():
    import sys
    from io import StringIO
    o, e = sys.stdout, sys.stderr
    try:
        sys.stdout = StringIO()
        sys.stderr = StringIO()
        yield
    finally:
        sys.stdout = o
        sys.stderr = e


# ─────────────────────────────────────────────
# Encode to base64 PNG
# ─────────────────────────────────────────────
def _to_b64(img_rgb: np.ndarray) -> str:
    ok, buf = cv2.imencode(".png", cv2.cvtColor(img_rgb, cv2.COLOR_RGB2BGR))
    if not ok:
        raise RuntimeError("PNG encode failed")
    return base64.b64encode(buf.tobytes()).decode()


# ─────────────────────────────────────────────
# Error fallback image
# ─────────────────────────────────────────────
def _err_img(img: np.ndarray, msg: str) -> np.ndarray:
    out = img.copy()
    h, w = out.shape[:2]
    cv2.rectangle(out, (0, 0), (w - 1, h - 1), (220, 30, 30), 4)
    cv2.putText(out, str(msg)[:55], (6, h // 2),
                cv2.FONT_HERSHEY_SIMPLEX, 0.5, (220, 30, 30), 1, cv2.LINE_AA)
    return out


# ─────────────────────────────────────────────
# Resolve dotted layer name
# ─────────────────────────────────────────────
def _get_layer(model, name):
    m = model
    for p in name.split("."):
        m = m[int(p)] if p.isdigit() else getattr(m, p)
    return m


# ─────────────────────────────────────────────
# Clean tensor copy (no stale graph)
# ─────────────────────────────────────────────
def _fresh(t, device):
    return t.detach().clone().to(device)


# ─────────────────────────────────────────────
# Normalize activation map
# ─────────────────────────────────────────────
def _normalize_map(cam: np.ndarray,
                   low_pct: float = 2.0,
                   high_pct: float = 99.5) -> np.ndarray:
    lo, hi = np.percentile(cam, low_pct), np.percentile(cam, high_pct)
    cam = np.clip(cam, lo, hi)
    cam -= cam.min()
    cam /= (cam.max() + 1e-8)
    return cam.astype(np.float32)


# ═══════════════════════════════════════════════
#  LIME  (unchanged — was working correctly)
# ═══════════════════════════════════════════════
def compute_lime(model, img_tensor, orig_np,
                 class_idx, target_layer, device=None):
    """
    LIME explanation — dark background, warm-colored top-K positive
    superpixels, white boundaries. Was working correctly; no changes.
    """
    try:
        from lime import lime_image
        from skimage.segmentation import mark_boundaries, slic

        device = device or torch.device("cuda" if torch.cuda.is_available() else "cpu")
        model  = model.to(device).eval()
        _, C, H, W = img_tensor.shape

        mean_t = torch.tensor(_IMAGENET_MEAN).view(1, 3, 1, 1).float().to(device)
        std_t  = torch.tensor(_IMAGENET_STD ).view(1, 3, 1, 1).float().to(device)

        def clf(images):
            imgs = torch.from_numpy(
                np.array(images, np.float32) / 255.0
            ).permute(0, 3, 1, 2)
            if imgs.shape[2] != H or imgs.shape[3] != W:
                imgs = F.interpolate(imgs, (H, W), mode='bilinear', align_corners=False)
            with torch.no_grad():
                return F.softmax(model((imgs.to(device) - mean_t) / std_t), 1).cpu().numpy()

        oh, ow = orig_np.shape[:2]
        disp = (np.array(Image.fromarray(orig_np).resize((W, H), Image.BILINEAR))
                if orig_np.shape[:2] != (H, W) else orig_np.copy())

        if class_idx is None:
            with torch.no_grad():
                class_idx = int(model(_fresh(img_tensor, device)).argmax(1).item())

        def seg_fn(img):
            return slic(img, n_segments=CPU_LIME_SEGMENTS,
                        compactness=8, sigma=1, start_label=0)

        explainer  = lime_image.LimeImageExplainer(random_state=42)
        num_samples = CPU_LIME_SAMPLES if device.type == "cpu" else 800

        with _suppress():
            exp = explainer.explain_instance(
                disp, clf,
                top_labels=1,
                hide_color=0,
                num_features=CPU_LIME_FEATURES if device.type == "cpu" else 12,
                num_samples=num_samples,
                random_seed=42,
                segmentation_fn=seg_fn,
            )

        label    = exp.top_labels[0]
        segments = exp.segments
        seg_wts  = dict(exp.local_exp[label])

        wmap = np.zeros(segments.shape, np.float32)
        for sid, w in seg_wts.items():
            wmap[segments == sid] = w
        abs_max = np.abs(wmap).max() + 1e-8
        wmap   /= abs_max
        _record_map(wmap, signed=True,
                    regions_for=sum(1 for w in seg_wts.values() if w > 0),
                    regions_against=sum(1 for w in seg_wts.values() if w < 0))

        img_f   = disp.astype(np.float32) / 255.0
        overlay = img_f * 0.40

        pos_ids = [(sid, w) for sid, w in seg_wts.items() if w > 0]
        neg_ids = [(sid, w) for sid, w in seg_wts.items() if w < 0]

        if pos_ids:
            pos_vals = np.array([w for _, w in pos_ids])
            pos_norm = ((pos_vals - pos_vals.min())
                        / (pos_vals.max() - pos_vals.min() + 1e-8))
            cmap_warm = plt_cmap_to_lut("YlOrRd")
            for i, (sid, _) in enumerate(pos_ids):
                mask  = (segments == sid)
                col   = cmap_warm[int(pos_norm[i] * 255)]
                col_f = np.array(col, np.float32) / 255.0
                overlay[mask] = img_f[mask] * 0.35 + col_f * 0.65

        if neg_ids:
            for sid, w in neg_ids:
                mask = (segments == sid)
                neg_strength = min(abs(w) / abs_max, 1.0)
                blue_f = np.array([0.05, 0.40, 0.95], np.float32)
                overlay[mask] = img_f[mask] * 0.45 + blue_f * 0.55 * neg_strength

        overlay   = np.clip(overlay, 0, 1)
        result    = mark_boundaries(overlay, segments,
                                    color=(1.0, 1.0, 1.0), mode='outer')
        result_u8 = np.clip(result * 255, 0, 255).astype(np.uint8)

        if result_u8.shape[:2] != (oh, ow):
            result_u8 = np.array(
                Image.fromarray(result_u8).resize((ow, oh), Image.BILINEAR)
            )
        return result_u8

    except Exception as e:
        logger.error("LIME: %s", e, exc_info=True)
        return _err_img(orig_np, f"LIME: {e}")


def plt_cmap_to_lut(name: str) -> np.ndarray:
    """Convert a matplotlib colormap to a 256×3 uint8 LUT."""
    import matplotlib.pyplot as plt
    cmap = plt.get_cmap(name)
    lut  = (np.array([cmap(i / 255)[:3] for i in range(256)]) * 255).astype(np.uint8)
    return lut


# ═══════════════════════════════════════════════
#  SHAP  (unchanged — was working correctly)
# ═══════════════════════════════════════════════
def _integrated_gradients(model, img_tensor, class_idx, device, steps=80):
    model.eval()
    inp      = _fresh(img_tensor, device)
    baseline = torch.zeros_like(inp)
    alphas   = torch.linspace(0, 1, steps, device=device).view(steps, 1, 1, 1)
    interp   = baseline + alphas * (inp - baseline)
    interp.requires_grad_(True)
    model.zero_grad(set_to_none=True)
    out = model(interp)
    out[:, class_idx].sum().backward()
    grads = interp.grad.detach()
    ig    = (inp - baseline).squeeze(0) * grads.mean(0)
    return ig.sum(0).detach().cpu().numpy()


def _smooth_ig(model, img_tensor, class_idx, device,
               steps=80, noise_sigma=0.08, samples=6):
    inp = _fresh(img_tensor, device)
    acc = None
    for _ in range(samples):
        noise = torch.randn_like(inp) * noise_sigma
        noisy = torch.clamp(inp + noise, -3.0, 3.0)
        ig    = _integrated_gradients(model, noisy, class_idx, device, steps=steps)
        acc   = ig if acc is None else (acc + ig)
    return acc / float(samples)


def compute_shap(model, img_tensor, orig_np,
                 class_idx, target_layer, device=None):
    """
    SHAP via Integrated Gradients / GradientExplainer.
    Original image base, red=positive attribution, blue=negative.
    Was working correctly; no changes.
    """
    try:
        device = device or torch.device("cuda" if torch.cuda.is_available() else "cpu")
        model  = model.to(device).eval()

        if class_idx is None:
            with torch.no_grad():
                class_idx = int(model(_fresh(img_tensor, device)).argmax(1).item())

        Ho, Wo       = orig_np.shape[:2]
        _, C, Hi, Wi = img_tensor.shape

        if device.type != "cpu":
            try:
                import shap
                inp    = _fresh(img_tensor, device)
                bg_bgr = cv2.GaussianBlur(
                    cv2.cvtColor(orig_np, cv2.COLOR_RGB2BGR), (51, 51), 30
                )
                bg_rgb = cv2.cvtColor(bg_bgr, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.
                mn  = np.array(_IMAGENET_MEAN, np.float32)
                sd  = np.array(_IMAGENET_STD,  np.float32)
                bg_t = torch.from_numpy(
                    ((bg_rgb - mn) / sd).transpose(2, 0, 1)
                ).unsqueeze(0).float().to(device)
                if bg_t.shape[2] != Hi or bg_t.shape[3] != Wi:
                    bg_t = F.interpolate(bg_t, (Hi, Wi), mode='bilinear', align_corners=False)

                ex = shap.GradientExplainer(model, bg_t)
                with _suppress():
                    sv = ex.shap_values(inp, nsamples=64, ranked_outputs=None)
                sv = np.array(sv[class_idx] if isinstance(sv, list) else sv)
                if sv.ndim == 4: sv = sv[0]
                if sv.ndim == 3: sv = sv.sum(0)
                ig_map = sv.astype(np.float32)
            except Exception as ge:
                logger.warning("GradientExplainer failed (%s), using IG.", ge)
                ig_map = _smooth_ig(model, img_tensor, class_idx, device,
                                    steps=48, noise_sigma=0.045, samples=2)
        else:
            ig_map = _smooth_ig(model, img_tensor, class_idx, device,
                                steps=CPU_IG_STEPS,
                                noise_sigma=CPU_IG_NOISE_SIGMA,
                                samples=CPU_IG_SMOOTH_SAMPLES)

        if ig_map.shape != (Ho, Wo):
            ig_map = cv2.resize(ig_map, (Wo, Ho), interpolation=cv2.INTER_LINEAR)

        lo, hi = np.percentile(ig_map, 1), np.percentile(ig_map, 99)
        ig_map = np.clip(ig_map, lo, hi)
        ig_map = ig_map / (np.max(np.abs(ig_map)) + 1e-8)
        ig_map = np.sign(ig_map) * (np.abs(ig_map) ** 0.75)
        _record_map(ig_map, signed=True)

        pos      = np.clip(ig_map, 0, 1)
        neg      = np.clip(-ig_map, 0, 1)
        strength = np.maximum(pos, neg)
        strength = cv2.GaussianBlur(strength, (0, 0), sigmaX=1.5, sigmaY=1.5)

        pos_u8  = (pos * 255).astype(np.uint8)
        neg_u8  = (neg * 255).astype(np.uint8)
        pos_rgb = cv2.cvtColor(
            cv2.applyColorMap(pos_u8, cv2.COLORMAP_HOT), cv2.COLOR_BGR2RGB
        ).astype(np.float32)
        neg_rgb = cv2.cvtColor(
            cv2.applyColorMap(neg_u8, cv2.COLORMAP_WINTER), cv2.COLOR_BGR2RGB
        ).astype(np.float32)

        color = np.where((pos >= neg)[..., None], pos_rgb, neg_rgb)
        alpha = np.clip(np.power(strength, 0.85) * 0.80, 0, 0.80)
        alpha[strength < 0.12] = 0.0
        alpha = alpha[..., None]

        orig_f = orig_np.astype(np.float32)
        out    = orig_f * (1.0 - alpha) + color * alpha
        return np.clip(out, 0, 255).astype(np.uint8)

    except Exception as e:
        logger.error("SHAP: %s", e, exc_info=True)
        return _err_img(orig_np, f"SHAP: {e}")


# ═══════════════════════════════════════════════
#  SCORE-CAM  (Gradient-free activation weighting)
# ═══════════════════════════════════════════════
def compute_score_cam(model, img_tensor, orig_np,
                      class_idx, target_layer="backbone.6", device=None):
    """
    Score-CAM: Gradient-free class activation mapping.
    
    Instead of gradients, uses class score change when each
    activation channel is masked. No backward pass needed.
    Very clean, no noise from conflicting gradients.
    """
    try:
        device = device or torch.device("cuda" if torch.cuda.is_available() else "cpu")
        model  = model.to(device).eval()
        
        h_orig, w_orig = orig_np.shape[:2]
        
        # Extract activations from target layer
        activations = {}
        def hook_fn(module, input, output):
            activations['output'] = output.detach()
        
        # Find and hook the target layer
        target_module = None
        for name, module in model.named_modules():
            if name == target_layer:
                target_module = module
                break
        
        if target_module is None:
            raise RuntimeError(f"Layer {target_layer} not found")
        
        hook = target_module.register_forward_hook(hook_fn)
        
        try:
            with torch.no_grad():
                _ = model(img_tensor.to(device))
            
            acts = activations['output'].squeeze(0).cpu().numpy()  # (C, H, W)

            # Limit channels on CPU so Score-CAM doesn't block the stream.
            num_channels = acts.shape[0]
            max_ch = CPU_SCORECAM_MAX_CHANNELS if device.type == "cpu" else min(64, num_channels)
            if num_channels > max_ch:
                # Keep channels with strongest mean activation.
                ch_strength = acts.reshape(num_channels, -1).mean(axis=1)
                selected = np.argsort(ch_strength)[-max_ch:]
                acts = acts[selected]
                num_channels = acts.shape[0]

            # Compute score for each channel mask
            scores = []
            for c in range(num_channels):
                # Mask: only this channel
                mask = acts[c:c+1, :, :]  # (1, H, W)
                mask = (mask - mask.min()) / (mask.max() - mask.min() + 1e-8)
                
                # Resize mask to input size
                mask_resized = cv2.resize(mask[0], (img_tensor.shape[-1], img_tensor.shape[-2]),
                                         interpolation=cv2.INTER_LINEAR)
                mask_resized = torch.from_numpy(mask_resized).float().to(device)
                
                # Masked input
                masked_input = img_tensor * mask_resized
                
                # Get score for target class
                with torch.no_grad():
                    outputs = model(masked_input)
                    score = torch.nn.functional.softmax(outputs, dim=1)[0, class_idx].item()
                    scores.append(score)
            
            scores = np.array(scores)
            scores = np.maximum(scores, 0)  # ReLU
            
            # Weighted combination of activations
            score_cam = np.zeros_like(acts[0], dtype=np.float32)
            for c in range(num_channels):
                score_cam += scores[c] * acts[c]
            
            # Normalize and resize
            score_cam = score_cam / (np.max(np.abs(score_cam)) + 1e-8)
            score_cam = cv2.resize(score_cam, (w_orig, h_orig), interpolation=cv2.INTER_LINEAR)
            score_cam = np.clip(score_cam, 0, 1)
            _record_map(score_cam)
            
            # JET colormap
            score_cam_u8 = (score_cam * 255).astype(np.uint8)
            scorecam_jet = cv2.applyColorMap(score_cam_u8, cv2.COLORMAP_JET)
            scorecam_rgb = cv2.cvtColor(scorecam_jet, cv2.COLOR_BGR2RGB).astype(np.float32)
            
            # Blend with original
            alpha_map = score_cam * 0.6
            alpha_map = alpha_map[..., None]
            orig_f = orig_np.astype(np.float32)
            result = orig_f * (1.0 - alpha_map) + scorecam_rgb * alpha_map
            
            return np.clip(result, 0, 255).astype(np.uint8)
        
        finally:
            hook.remove()
    
    except Exception as e:
        logger.error("Score-CAM: %s", e, exc_info=True)
        return _err_img(orig_np, f"Score-CAM: {e}")


# ═══════════════════════════════════════════════
#  SALIENCY MAPS  (Input-level gradient magnitude)
# ═══════════════════════════════════════════════
def compute_saliency(model, img_tensor, orig_np,
                     class_idx, target_layer=None, device=None):
    """
    Saliency Map: Shows which input pixels most affect the class score.
    
    Computes gradient of class score w.r.t. input image.
    Simple, fast, gradient-based but at input level (no layer needed).
    """
    try:
        device = device or torch.device("cuda" if torch.cuda.is_available() else "cpu")
        model  = model.to(device).eval()
        
        h_orig, w_orig = orig_np.shape[:2]
        
        # Requires gradient w.r.t. input
        img_copy = img_tensor.clone().detach().to(device)
        img_copy.requires_grad_(True)
        
        # Forward pass
        outputs = model(img_copy)
        loss = outputs[0, class_idx]
        
        # Backward
        loss.backward()
        
        # Use channel-averaged absolute gradients (less dot-like than channel max)
        grad = img_copy.grad.detach().abs().cpu().numpy()
        if grad.ndim == 4:
            grad = grad[0]  # (C, H, W)
        saliency = np.mean(grad, axis=0)

        # Robust normalize and stronger smoothing for region-level maps
        saliency = _normalize_map(saliency.astype(np.float32), low_pct=0.5, high_pct=99.0)
        saliency = cv2.GaussianBlur(saliency, (0, 0), sigmaX=2.4, sigmaY=2.4)
        saliency = _normalize_map(saliency, low_pct=0.0, high_pct=100.0)
        
        # Resize if needed
        if saliency.shape != (h_orig, w_orig):
            saliency = cv2.resize(saliency, (w_orig, h_orig), interpolation=cv2.INTER_LINEAR)
        _record_map(saliency)

        # Apply Viridis colormap (requires uint8 single-channel)
        saliency_u8 = np.clip(saliency * 255.0, 0, 255).astype(np.uint8)
        try:
            saliency_vir = cv2.applyColorMap(saliency_u8, cv2.COLORMAP_VIRIDIS)
        except Exception:
            saliency_vir = cv2.applyColorMap(saliency_u8, cv2.COLORMAP_JET)
        saliency_rgb = cv2.cvtColor(saliency_vir, cv2.COLOR_BGR2RGB).astype(np.float32)
        
        # Blend with mild gamma so medium-importance regions are visible
        alpha_map = np.power(saliency, 0.72) * 0.62
        alpha_map = alpha_map[..., None]
        orig_f = orig_np.astype(np.float32)
        result = orig_f * (1.0 - alpha_map) + saliency_rgb * alpha_map
        
        return np.clip(result, 0, 255).astype(np.uint8)
    
    except Exception as e:
        logger.error("Saliency: %s", e, exc_info=True)
        return _err_img(orig_np, f"Saliency: {e}")


# ═══════════════════════════════════════════════
#  INTEGRATED GRADIENTS  (Standalone)
# ═══════════════════════════════════════════════
def compute_integrated_gradients(model, img_tensor, orig_np,
                                 class_idx, target_layer=None, device=None):
    """
    Standalone Integrated Gradients map (separate from SHAP fallback).
    """
    try:
        device = device or torch.device("cuda" if torch.cuda.is_available() else "cpu")
        h_orig, w_orig = orig_np.shape[:2]

        ig_map = _smooth_ig(
            model,
            img_tensor,
            class_idx,
            device,
            steps=max(24, CPU_IG_STEPS),
            noise_sigma=0.0,
            samples=1,
        )

        if ig_map.shape != (h_orig, w_orig):
            ig_map = cv2.resize(ig_map, (w_orig, h_orig), interpolation=cv2.INTER_LINEAR)

        ig_abs = np.abs(ig_map)
        ig_abs = _normalize_map(ig_abs.astype(np.float32), low_pct=1.0, high_pct=99.5)
        ig_abs = cv2.GaussianBlur(ig_abs, (0, 0), sigmaX=1.2, sigmaY=1.2)
        ig_abs = _normalize_map(ig_abs, low_pct=0.0, high_pct=100.0)
        _record_map(ig_abs)

        ig_u8 = (ig_abs * 255).astype(np.uint8)
        ig_rgb = cv2.cvtColor(cv2.applyColorMap(ig_u8, cv2.COLORMAP_HOT), cv2.COLOR_BGR2RGB).astype(np.float32)

        alpha = (ig_abs * 0.6)[..., None]
        out = orig_np.astype(np.float32) * (1.0 - alpha) + ig_rgb * alpha
        return np.clip(out, 0, 255).astype(np.uint8)

    except Exception as e:
        logger.error("Integrated Gradients: %s", e, exc_info=True)
        return _err_img(orig_np, f"Integrated Gradients: {e}")


# ═══════════════════════════════════════════════
#  SMOOTHGRAD  (Noise-averaged saliency)
# ═══════════════════════════════════════════════
def compute_smoothgrad(model, img_tensor, orig_np,
                       class_idx, target_layer=None, device=None,
                       samples=4, noise_sigma=0.10):
    """
    SmoothGrad: average saliency over noisy samples for cleaner maps.
    """
    try:
        device = device or torch.device("cuda" if torch.cuda.is_available() else "cpu")
        model = model.to(device).eval()
        h_orig, w_orig = orig_np.shape[:2]

        base = img_tensor.detach().to(device)
        acc = None

        for _ in range(samples):
            noisy = (base + torch.randn_like(base) * noise_sigma).clamp(0, 1).detach()
            noisy.requires_grad_(True)

            out = model(noisy)
            loss = out[0, class_idx]
            model.zero_grad(set_to_none=True)
            loss.backward()

            grad = noisy.grad.detach().abs().max(dim=1)[0].cpu().numpy()
            acc = grad if acc is None else (acc + grad)

        sm = (acc / max(1, samples)).squeeze(0)
        sm = _normalize_map(sm.astype(np.float32), low_pct=1.0, high_pct=99.5)
        sm = cv2.GaussianBlur(sm, (0, 0), sigmaX=1.4, sigmaY=1.4)
        sm = _normalize_map(sm, low_pct=0.0, high_pct=100.0)

        if sm.shape != (h_orig, w_orig):
            sm = cv2.resize(sm, (w_orig, h_orig), interpolation=cv2.INTER_LINEAR)
        _record_map(sm)

        sm_u8 = (sm * 255).astype(np.uint8)
        sm_rgb = cv2.cvtColor(cv2.applyColorMap(sm_u8, cv2.COLORMAP_INFERNO), cv2.COLOR_BGR2RGB).astype(np.float32)

        alpha = (sm * 0.58)[..., None]
        out = orig_np.astype(np.float32) * (1.0 - alpha) + sm_rgb * alpha
        return np.clip(out, 0, 255).astype(np.uint8)

    except Exception as e:
        logger.error("SmoothGrad: %s", e, exc_info=True)
        return _err_img(orig_np, f"SmoothGrad: {e}")


# ═══════════════════════════════════════════════
#  GRADIENT × INPUT  (Element-wise importance)
# ═══════════════════════════════════════════════
def compute_gradient_input(model, img_tensor, orig_np,
                           class_idx, target_layer=None, device=None):
    """
    Gradient × Input: Element-wise product of input gradients and input values.
    
    Shows which pixels, when multiplied by their gradient, have highest impact.
    Similar to SaliencyxInput, but simpler than Integrated Gradients.
    """
    try:
        device = device or torch.device("cuda" if torch.cuda.is_available() else "cpu")
        model  = model.to(device).eval()
        
        h_orig, w_orig = orig_np.shape[:2]
        
        img_copy = img_tensor.clone().detach().to(device)
        img_copy.requires_grad_(True)
        
        outputs = model(img_copy)
        loss = outputs[0, class_idx]
        loss.backward()
        
        # Gradient magnitude at each pixel, drop batch axis -> (H, W)
        grad = img_copy.grad.abs().max(dim=1)[0].detach().cpu().numpy()
        if grad.ndim == 3:
            grad = grad[0]
        
        # Input normalized to [0, 1]
        inp = img_tensor.squeeze().detach().cpu().numpy()  # (C, H, W)
        inp = inp.mean(axis=0)  # average across channels
        
        # Product: element-wise importance
        importance = grad * inp
        
        # Normalize
        importance = (importance - importance.min()) / (importance.max() - importance.min() + 1e-8)
        
        # Blur for smoothness
        importance = cv2.GaussianBlur(importance, (0, 0), sigmaX=1.5, sigmaY=1.5)
        importance = (importance - importance.min()) / (importance.max() - importance.min() + 1e-8)
        
        if importance.shape != (h_orig, w_orig):
            importance = cv2.resize(importance, (w_orig, h_orig), interpolation=cv2.INTER_LINEAR)
        _record_map(importance)

        # Plasma colormap (purple → yellow)
        importance_u8 = np.clip(importance * 255.0, 0, 255).astype(np.uint8)
        try:
            importance_plasma = cv2.applyColorMap(importance_u8, cv2.COLORMAP_PLASMA)
        except Exception:
            importance_plasma = cv2.applyColorMap(importance_u8, cv2.COLORMAP_JET)
        importance_rgb = cv2.cvtColor(importance_plasma, cv2.COLOR_BGR2RGB).astype(np.float32)
        
        # Blend
        alpha_map = importance * 0.6
        alpha_map = alpha_map[..., None]
        orig_f = orig_np.astype(np.float32)
        result = orig_f * (1.0 - alpha_map) + importance_rgb * alpha_map
        
        return np.clip(result, 0, 255).astype(np.uint8)
    
    except Exception as e:
        logger.error("Gradient×Input: %s", e, exc_info=True)
        return _err_img(orig_np, f"Gradient×Input: {e}")


# ═══════════════════════════════════════════════
#  OCCLUSION SENSITIVITY  (Sliding window masking)
# ═══════════════════════════════════════════════
def compute_occlusion(model, img_tensor, orig_np,
                      class_idx, target_layer=None, device=None,
                      patch_size=32, stride=16):
    """
    Occlusion Sensitivity: Slide a mask patch and measure score drop.
    
    High drop = that region is important for the prediction.
    Intuitive visualization showing spatial importance.
    """
    try:
        device = device or torch.device("cuda" if torch.cuda.is_available() else "cpu")
        model  = model.to(device).eval()
        
        H, W = img_tensor.shape[-2], img_tensor.shape[-1]
        if device.type == "cpu":
            patch_size = CPU_OCC_PATCH_SIZE
            stride = CPU_OCC_STRIDE
        h_orig, w_orig = orig_np.shape[:2]
        
        # Baseline score (unmasked)
        with torch.no_grad():
            baseline_out = model(img_tensor.to(device))
            baseline_score = torch.nn.functional.softmax(baseline_out, dim=1)[0, class_idx].item()
        
        # Occlusion map: score drop at each patch
        temp = []
        for y in range(0, H - patch_size + 1, stride):
            row = []
            for x in range(0, W - patch_size + 1, stride):
                # Mask out patch
                img_masked = img_tensor.clone()
                img_masked[0, :, y:y+patch_size, x:x+patch_size] = 0
                
                with torch.no_grad():
                    out = model(img_masked.to(device))
                    score = torch.nn.functional.softmax(out, dim=1)[0, class_idx].item()
                
                drop = baseline_score - score
                row.append(max(0, drop))  # Only positive drops
            temp.append(row)
        
        if not temp or not temp[0]:
            raise RuntimeError("Could not compute occlusion map")
        
        occlusion_map = np.array(temp, dtype=np.float32)
        max_drop = float(occlusion_map.max())

        # Upsample to original size
        occlusion_map = cv2.resize(occlusion_map, (W, H), interpolation=cv2.INTER_LINEAR)
        occlusion_map = (occlusion_map - occlusion_map.min()) / (occlusion_map.max() - occlusion_map.min() + 1e-8)
        
        # Blur for smoothness
        occlusion_map = cv2.GaussianBlur(occlusion_map, (0, 0), sigmaX=2.0, sigmaY=2.0)
        occlusion_map = (occlusion_map - occlusion_map.min()) / (occlusion_map.max() - occlusion_map.min() + 1e-8)
        _record_map(occlusion_map,
                    baseline_confidence=round(baseline_score * 100, 1),
                    largest_drop=round(max_drop * 100, 1),
                    patch_px=patch_size)

        # Cool colormap (blue → red shows importance)
        occ_u8 = (occlusion_map * 255).astype(np.uint8)
        occ_cool = cv2.applyColorMap(occ_u8, cv2.COLORMAP_COOL)
        occ_rgb = cv2.cvtColor(occ_cool, cv2.COLOR_BGR2RGB).astype(np.float32)
        
        # Blend
        alpha_map = occlusion_map * 0.65
        alpha_map = alpha_map[..., None]
        orig_f = orig_np.astype(np.float32)
        result = orig_f * (1.0 - alpha_map) + occ_rgb * alpha_map
        
        return np.clip(result, 0, 255).astype(np.uint8)
    
    except Exception as e:
        logger.error("Occlusion: %s", e, exc_info=True)
        return _err_img(orig_np, f"Occlusion: {e}")


# ═══════════════════════════════════════════════
#  DEEPLIFT-STYLE  (Reference-based importance)
# ═══════════════════════════════════════════════
def compute_deeplift(model, img_tensor, orig_np,
                     class_idx, target_layer=None, device=None):
    """
    DeepLIFT-style: Compare gradients against a reference (blurred/zero) baseline.
    
    Shows how much each pixel contributes relative to baseline.
    Useful for understanding deviation from "neutral" background.
    """
    try:
        device = device or torch.device("cuda" if torch.cuda.is_available() else "cpu")
        model  = model.to(device).eval()
        
        h_orig, w_orig = orig_np.shape[:2]
        
        # Reference input: blurred (neutral baseline)
        inp_np = img_tensor.squeeze().detach().cpu().numpy()  # (C, H, W)
        blurred = np.array([cv2.GaussianBlur(inp_np[c], (15, 15), 0) for c in range(3)])
        
        # Gradient w.r.t. input image
        img_copy = img_tensor.clone().detach().to(device)
        img_copy.requires_grad_(True)
        
        outputs = model(img_copy)
        loss = outputs[0, class_idx]
        loss.backward()
        
        # Full per-channel gradient and per-channel input delta
        grad = img_copy.grad.detach().cpu().numpy()
        if grad.ndim == 4:
            grad = grad[0]  # (C, H, W)

        inp_diff = inp_np - blurred  # (C, H, W)

        # DeepLIFT-style contribution: mean over channels of |grad * delta|
        deeplift = np.mean(np.abs(grad * inp_diff), axis=0)

        # Robust normalize + stronger smoothing to avoid isolated dots
        deeplift = _normalize_map(deeplift.astype(np.float32), low_pct=0.5, high_pct=99.0)
        deeplift = cv2.GaussianBlur(deeplift, (0, 0), sigmaX=2.2, sigmaY=2.2)
        deeplift = _normalize_map(deeplift, low_pct=0.0, high_pct=100.0)
        
        if deeplift.shape != (h_orig, w_orig):
            deeplift = cv2.resize(deeplift, (w_orig, h_orig), interpolation=cv2.INTER_LINEAR)
        _record_map(deeplift)

        # Use widely supported colormap to avoid OpenCV-version issues.
        dl_u8 = np.clip(deeplift * 255.0, 0, 255).astype(np.uint8)
        try:
            dl_twilight = cv2.applyColorMap(dl_u8, cv2.COLORMAP_HOT)
        except Exception:
            dl_twilight = cv2.applyColorMap(dl_u8, cv2.COLORMAP_JET)
        dl_rgb = cv2.cvtColor(dl_twilight, cv2.COLOR_BGR2RGB).astype(np.float32)
        
        # Blend with mild gamma so object regions appear broader
        alpha_map = np.power(deeplift, 0.74) * 0.64
        alpha_map = alpha_map[..., None]
        orig_f = orig_np.astype(np.float32)
        result = orig_f * (1.0 - alpha_map) + dl_rgb * alpha_map
        
        return np.clip(result, 0, 255).astype(np.uint8)
    
    except Exception as e:
        logger.error("DeepLIFT: %s", e, exc_info=True)
        return _err_img(orig_np, f"DeepLIFT: {e}")


# ─────────────────────────────────────────────
# Normalise PIL / float images → uint8 RGB
# ─────────────────────────────────────────────
def _norm(img):
    if isinstance(img, Image.Image):
        img = np.array(img.convert("RGB"))
    if img.dtype != np.uint8:
        img = np.clip(img * 255, 0, 255).astype(np.uint8)
    return img


# ─────────────────────────────────────────────
# Streaming generator — called by routes.py
# ─────────────────────────────────────────────
def generate_xai_stream(model, img_tensor, orig_np,
                         class_idx, target_layer="backbone.8", device=None,
                         selected_keys=None):
    """Yield (key, png_base64, seconds, raw) for each XAI method.

    raw is {"map": HxW float array, "signed": bool, ...extra measurements}
    or None if the method failed.
    """
    device  = device or torch.device("cuda" if torch.cuda.is_available() else "cpu")
    orig_np = _norm(orig_np)
    logger.info("[XAI] device=%s class=%s layer=%s", device, class_idx, target_layer)

    # ── FASTEST FIRST so users see results within seconds ──────────────────
    # Group 1: pure gradient methods  (~0.3-0.5s each)
    # Group 2: moderate methods       (~2-4s each)
    # Group 3: slow search methods    (~5-15s each, come last)
    method_map = [
        # Group 1 — instant
        ("saliency",              compute_saliency),
        ("gradient_input",        compute_gradient_input),
        ("deeplift",              compute_deeplift),
        # Group 2 — moderate
        ("integrated_gradients",  compute_integrated_gradients),
        ("smoothgrad",            compute_smoothgrad),
        ("shap",                  compute_shap),
        # Group 3 — slow (iterative / search-based)
        ("score_cam",             compute_score_cam),
        ("occlusion",             compute_occlusion),
        ("lime",                  compute_lime),
    ]
    if selected_keys:
        selected = set(selected_keys)
        method_map = [item for item in method_map if item[0] in selected]

    for key, fn in method_map:
        t0 = time.time()
        _take_map()  # clear anything left from a previous method
        try:
            # Methods that don't need target_layer
            if key in ["saliency", "integrated_gradients", "smoothgrad", "gradient_input", "occlusion", "deeplift"]:
                img = fn(model, img_tensor, orig_np, class_idx, target_layer=None, device=device)
            else:
                img = fn(model, img_tensor, orig_np, class_idx, target_layer, device=device)
            if img.dtype != np.uint8:
                img = np.clip(img * 255, 0, 255).astype(np.uint8)
            b64 = _to_b64(img)
            logger.info("[XAI] %s done in %.1fs", key, time.time() - t0)
        except Exception as e:
            logger.error("[XAI] %s: %s", key, e, exc_info=True)
            b64 = _to_b64(_err_img(orig_np, f"{key}: {e}"))
        # raw is None when the method failed
        yield key, b64, round(time.time() - t0, 2), _take_map()


def generate_all_xai(model, img_tensor, orig_np,
                      class_idx, target_layer="backbone.8", device=None) -> dict:
    return {k: b for k, b, _, _ in generate_xai_stream(
        model, img_tensor, orig_np, class_idx, target_layer, device=device)}