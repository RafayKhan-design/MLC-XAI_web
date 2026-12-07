Place the trained MLRSNet checkpoint here:

    model_saved/MLRSNet/fold_1.pth

It must be a plain PyTorch state_dict for app/utils/model_loader.py::MLRSNetModel
(EfficientNet-B3 + ASGR2D/DDFSG2D/HMCA2D, 46 classes).

The weights were NOT included in the ZIP that this project was completed from
(.gitignore keeps *.pth out and the file is normally pulled through Git LFS,
see .gitattributes). Without the file the server starts but classification
returns "Model not loaded". Alternatives: set MODEL_PATH to another location,
or set MODEL_URL so the server downloads it on first start.
