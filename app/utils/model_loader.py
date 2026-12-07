"""
Model loader for the MLRSNet model.
"""

import torch
import torch.nn as nn
import torch.nn.functional as F
import torchvision.models as tvm
import os
import threading
import urllib.request
from pathlib import Path

# Global model cache
_model_cache = None
_device_cache = None


# =============================================================================
# DROPPATH
# =============================================================================
class DropPath(nn.Module):
    def __init__(self, p=0.1):
        super().__init__()
        self.p = p

    def forward(self, x):
        if not self.training or self.p == 0:
            return x
        keep = 1 - self.p
        shape = (x.shape[0],) + (1,) * (x.ndim - 1)
        mask = torch.rand(shape, device=x.device) < keep
        return x * mask.float() / keep


# =============================================================================
# NOVEL MODULES
# =============================================================================
class ASGR2D(nn.Module):
    def __init__(self, C, k=8, r=8, dp=0.1):
        super().__init__()
        self.C, self.k = C, min(k, C)
        mid = max(C // r, 8)
        self.enc = nn.Sequential(nn.Linear(C, mid), nn.GELU())
        self.gc = nn.Linear(mid, mid, bias=False)
        self.dec = nn.Linear(mid, 1)
        self.temp = nn.Parameter(torch.zeros(1))
        self.dp = DropPath(dp)
        self.norm = nn.LayerNorm(C)
        for m in [self.enc[0], self.gc, self.dec]:
            if hasattr(m, 'weight'):
                nn.init.xavier_uniform_(m.weight)
            if hasattr(m, 'bias') and m.bias is not None:
                nn.init.zeros_(m.bias)

    def forward(self, x):
        B, C = x.shape[:2]
        s = x.mean([2, 3])
        sn = self.norm(s)
        n = F.normalize(sn, dim=-1)
        A = torch.bmm(n.unsqueeze(2), n.unsqueeze(1))
        A = A / self.temp.exp().clamp(0.05, 5.0)
        if self.k < C:
            tv, _ = torch.topk(A, self.k, dim=-1)
            A = A.masked_fill(A < tv[..., -1:].expand_as(A), float('-inf'))
        A = torch.softmax(A, dim=-1)
        h = self.enc(sn.unsqueeze(1).expand(B, C, C))
        h = F.gelu(self.gc(torch.bmm(A, h)))
        at = torch.sigmoid(self.dec(h)).view(B, C, 1, 1)
        return x + self.dp(x * at - x)


class DDFSG2D(nn.Module):
    """MLP frequency branch — NO FFT, zero shape issues."""

    def __init__(self, C, sk=3, dp=0.1):
        super().__init__()
        pad = sk // 2
        mid = max(C // 4, 8)
        self.freq = nn.Sequential(nn.Linear(C, mid), nn.GELU(), nn.Linear(mid, C))
        self.freq_bn = nn.BatchNorm1d(C)
        self.spat = nn.Sequential(
            nn.Conv2d(C, C, sk, padding=pad, groups=C, bias=False),
            nn.BatchNorm2d(C), nn.GELU())
        self.gate = nn.Sequential(
            nn.Linear(C, mid), nn.GELU(), nn.Linear(mid, C), nn.Sigmoid())
        self.dp = DropPath(dp)
        for m in self.modules():
            if isinstance(m, nn.Conv2d):
                nn.init.kaiming_normal_(m.weight)
            elif isinstance(m, nn.Linear):
                nn.init.xavier_uniform_(m.weight)
                if m.bias is not None:
                    nn.init.zeros_(m.bias)

    def forward(self, x):
        B, C, H, W = x.shape
        s = x.mean([2, 3])
        xf = self.freq_bn(self.freq(s)).view(B, C, 1, 1).expand_as(x)
        xs = self.spat(x)
        g = self.gate(s).view(B, C, 1, 1)
        return x + self.dp(g * xf + (1 - g) * xs - x)


class HMCA2D(nn.Module):
    def __init__(self, C, scales=(1, 2, 3), drop=0.1, dp=0.1):
        super().__init__()
        self.scales = scales
        self.ns = len(scales)
        self.proj = nn.ModuleList([
            nn.Sequential(nn.Conv2d(C, C, 1, bias=False), nn.BatchNorm2d(C), nn.GELU())
            for _ in scales])
        self.attn = nn.Sequential(
            nn.Linear(C * self.ns, self.ns), nn.Dropout(drop), nn.Softmax(dim=-1))
        self.fuse = nn.Sequential(
            nn.Conv2d(C * 2, C, 1, bias=False), nn.BatchNorm2d(C), nn.GELU())
        self.dp = DropPath(dp)
        for m in self.modules():
            if isinstance(m, nn.Conv2d):
                nn.init.kaiming_normal_(m.weight)
            elif isinstance(m, nn.Linear):
                nn.init.xavier_uniform_(m.weight)
                if m.bias is not None:
                    nn.init.zeros_(m.bias)

    @staticmethod
    def _dil(x, k):
        return F.max_pool2d(x, k, 1, k // 2)

    @staticmethod
    def _ero(x, k):
        return -F.max_pool2d(-x, k, 1, k // 2)

    def forward(self, x):
        B, C = x.shape[:2]
        gs, ss = [], []
        for i, s in enumerate(self.scales):
            k = 2 * s + 1
            mg = self.proj[i](self._dil(x, k) - self._ero(x, k))
            gs.append(mg)
            ss.append(mg.mean([2, 3]))
        w = self.attn(torch.cat(ss, 1)).view(B, self.ns, 1, 1, 1)
        f = (w * torch.stack(gs, 1)).sum(1)
        return x + self.dp(self.fuse(torch.cat([x, f], 1)) - x)


# =============================================================================
# MODEL
# =============================================================================
class MLRSNetModel(nn.Module):
    def __init__(self, nc=46, drop=0.45, dp=0.15, freeze=4):
        super().__init__()
        # No ImageNet download needed: every backbone weight is overwritten by
        # the trained checkpoint (fold_1.pth) in load_model().
        bb = tvm.efficientnet_b3(weights=None)
        for i, ch in enumerate(bb.features.children()):
            if i < freeze:
                for p in ch.parameters():
                    p.requires_grad = False
        self.backbone = bb.features
        C = 1536
        self.asgr = ASGR2D(C, k=8, r=8, dp=dp)
        self.ddfsg = DDFSG2D(C, sk=3, dp=dp)
        self.hmca = HMCA2D(C, (1, 2, 3), dp=dp)
        self.gap = nn.AdaptiveAvgPool2d(1)
        self.gmp = nn.AdaptiveMaxPool2d(1)
        self.drop1 = nn.Dropout(drop)
        self.fc1 = nn.Linear(C * 2, 512)
        self.bn = nn.BatchNorm1d(512)
        self.drop2 = nn.Dropout(drop * 0.5)
        self.fc2 = nn.Linear(512, nc)
        nn.init.xavier_uniform_(self.fc1.weight)
        nn.init.zeros_(self.fc1.bias)
        nn.init.xavier_uniform_(self.fc2.weight)
        nn.init.zeros_(self.fc2.bias)

    def forward(self, x):
        f = self.backbone(x)
        f = self.asgr(f)
        f = self.ddfsg(f)
        f = self.hmca(f)
        z = torch.cat([self.gap(f).flatten(1), self.gmp(f).flatten(1)], 1)
        z = self.drop1(z)
        z = F.gelu(self.bn(self.fc1(z)))
        return self.fc2(self.drop2(z))


_download_lock = threading.Lock()


def ensure_model_file(model_path, url=None):
    """
    Make sure the model weights exist locally.

    Normally the .pth file ships with the repo (Git LFS). As a fallback it
    can be downloaded on first start from the MODEL_URL environment variable
    (e.g. a GitHub Release or Hugging Face model file).
    """
    model_path = Path(model_path)
    if model_path.exists():
        try:
            if model_path.stat().st_size > 1024 * 1024:
                return model_path
        except OSError:
            pass

        try:
            header = model_path.read_bytes()[:256]
        except OSError:
            header = b''
        if b'version https://git-lfs.github.com/' not in header:
            return model_path

        model_path.unlink()

    url = url or os.environ.get('MODEL_URL')
    if not url:
        raise FileNotFoundError(
            f"Model weights not found at {model_path} and MODEL_URL is not set."
        )

    with _download_lock:
        if model_path.exists():
            return model_path
        model_path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = model_path.with_suffix(model_path.suffix + '.part')
        print(f"Downloading model weights from {url} ...")
        request = urllib.request.Request(url)
        # Only needed when MODEL_URL points at a private repo
        token = os.environ.get('HF_TOKEN') or os.environ.get('GITHUB_TOKEN')
        if token:
            request.add_header('Authorization', f'Bearer {token}')
            request.add_header('Accept', 'application/octet-stream')
        with urllib.request.urlopen(request, timeout=300) as resp, open(tmp_path, 'wb') as out:
            while True:
                chunk = resp.read(1024 * 1024)
                if not chunk:
                    break
                out.write(chunk)
        tmp_path.replace(model_path)
        print(f"Model weights saved to {model_path}")
    return model_path


def load_model(model_path=None, num_classes=46):
    """
    Load the MLRSNet model from disk.

    Args:
        model_path: Path to the model weights file
        num_classes: Number of output classes

    Returns:
        tuple: (model, device)
    """
    global _model_cache, _device_cache

    # Return cached model if available
    if _model_cache is not None:
        return _model_cache, _device_cache

    # Set device
    # TORCH_DEVICE=cpu is set on Hugging Face (see app.py)
    device = torch.device(
        os.environ.get('TORCH_DEVICE')
        or ('cuda' if torch.cuda.is_available() else 'cpu')
    )
    _device_cache = device

    # Load model
    model = MLRSNetModel(nc=num_classes, drop=0.45, dp=0.15, freeze=4)

    # Load weights
    if model_path is None:
        from flask import current_app
        model_path = current_app.config['MODEL_PATH']

    model_path = ensure_model_file(model_path)

    # Load state dict
    state_dict = torch.load(model_path, map_location=device, weights_only=False)
    model.load_state_dict(state_dict)

    # Set to evaluation mode
    model.to(device)
    model.eval()

    # Cache the model
    _model_cache = model

    print(f"Model loaded successfully on {device}")
    return model, device


def get_model():
    """Get the cached model or load it."""
    global _model_cache, _device_cache

    if _model_cache is None:
        return load_model()

    return _model_cache, _device_cache


def reset_model_cache():
    """Reset the model cache (useful for testing)."""
    global _model_cache, _device_cache
    _model_cache = None
    _device_cache = None