"""
Image preprocessing utilities for the MLRSNet model.
"""

import torch
from PIL import Image
from torchvision import transforms
from flask import current_app


def get_transform():
    """Get the preprocessing transform for the model."""
    return transforms.Compose([
        transforms.Resize((current_app.config['IMAGE_SIZE'], current_app.config['IMAGE_SIZE'])),
        transforms.ToTensor(),
        transforms.Normalize(
            mean=current_app.config['IMAGENET_MEAN'],
            std=current_app.config['IMAGENET_STD']
        )
    ])


def preprocess_image(image):
    """
    Preprocess a PIL Image for the model.

    Args:
        image: PIL Image object (RGB)

    Returns:
        torch.Tensor: Preprocessed image tensor
    """
    # Ensure RGB mode
    if image.mode != 'RGB':
        image = image.convert('RGB')

    # Apply transforms
    transform = get_transform()
    tensor = transform(image)

    # Add batch dimension
    return tensor.unsqueeze(0)


def validate_file(file):
    """
    Validate an uploaded file.

    Args:
        file: Werkzeug FileStorage object

    Returns:
        dict: {'valid': bool, 'error': str or None}
    """
    # Check file extension
    if file.filename:
        ext = file.filename.rsplit('.', 1)[-1].lower()
        if ext not in current_app.config['ALLOWED_EXTENSIONS']:
            return {
                'valid': False,
                'error': f"Invalid file extension: .{ext}. Allowed: jpg, jpeg, png"
            }

    # Check file size (by reading content)
    file.stream.seek(0, 2)  # Seek to end
    file_size = file.stream.tell()
    file.stream.seek(0)  # Reset to beginning

    max_size = 10 * 1024 * 1024  # 10MB per file
    if file_size > max_size:
        return {
            'valid': False,
            'error': f"File too large: {file_size / (1024 * 1024):.1f}MB. Maximum: 10MB"
        }

    # Verify image can be opened
    try:
        img = Image.open(file.stream)
        img.verify()  # Verify it's a valid image
        file.stream.seek(0)  # Reset stream
    except Exception as e:
        file.stream.seek(0)
        return {
            'valid': False,
            'error': f"Invalid image file: {str(e)}"
        }

    return {'valid': True, 'error': None}