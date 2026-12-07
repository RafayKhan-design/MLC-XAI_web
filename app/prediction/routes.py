"""
Classification routes for the MLRSNet application.
"""

import os
import json
import base64
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO

import numpy as np
from flask import Blueprint, render_template, request, jsonify, current_app, Response, stream_with_context, redirect, url_for
from flask_login import login_required, current_user
from werkzeug.utils import secure_filename
from PIL import Image

from app import db
from app.models import PredictionHistory
from app.utils.model_loader import load_model, get_model
from app.utils.preprocessing import preprocess_image, validate_file

prediction_bp = Blueprint('prediction', __name__)


def _history_thumbnail_b64(pil_image, size=224):
    """Create a compact thumbnail for DB history cards."""
    thumb = pil_image.copy().convert('RGB')
    thumb.thumbnail((size, size), Image.Resampling.LANCZOS)
    buf = BytesIO()
    thumb.save(buf, format='JPEG', quality=78, optimize=True)
    return base64.b64encode(buf.getvalue()).decode('utf-8')


def _save_history(user_id, class_name, class_idx, confidence_score, original_image):
    """Persist prediction (class name + confidence + original image thumbnail) to DB.
    Only the uploaded image is saved — no XAI maps.
    Keeps only the latest 30 entries per user.
    """
    entry = PredictionHistory(
        user_id=user_id,
        class_name=class_name,
        class_index=class_idx,
        confidence=float(confidence_score * 100.0),
        image_base64=_history_thumbnail_b64(original_image),   # original image only, no XAI
    )
    db.session.add(entry)
    db.session.flush()

    # Trim old entries so history table stays lightweight.
    all_ids = (
        db.session.query(PredictionHistory.id)
        .filter(PredictionHistory.user_id == user_id)
        .order_by(PredictionHistory.created_at.desc())
        .all()
    )
    if len(all_ids) > 30:
        stale_ids = [row[0] for row in all_ids[30:]]
        (
            db.session.query(PredictionHistory)
            .filter(PredictionHistory.id.in_(stale_ids))
            .delete(synchronize_session=False)
        )

    db.session.commit()


@prediction_bp.route('/api/history', methods=['GET'])
@login_required
def get_history():
    """Return recent prediction history for logged-in user."""
    try:
        limit = int(request.args.get('limit', 12))
    except ValueError:
        limit = 12
    limit = max(1, min(limit, 50))

    items = (
        db.session.query(PredictionHistory)
        .filter(PredictionHistory.user_id == current_user.id)
        .order_by(PredictionHistory.created_at.desc())
        .limit(limit)
        .all()
    )
    return jsonify({'success': True, 'history': [i.to_dict() for i in items]})


@prediction_bp.route('/api/history', methods=['DELETE'])
@login_required
def clear_history():
    """Clear all prediction history for logged-in user."""
    (
        db.session.query(PredictionHistory)
        .filter(PredictionHistory.user_id == current_user.id)
        .delete(synchronize_session=False)
    )
    db.session.commit()
    return jsonify({'success': True})


@prediction_bp.route('/api/history/<int:history_id>', methods=['DELETE'])
@login_required
def delete_history_item(history_id):
    """Delete a single history item belonging to logged-in user."""
    item = (
        db.session.query(PredictionHistory)
        .filter(
            PredictionHistory.id == history_id,
            PredictionHistory.user_id == current_user.id,
        )
        .first()
    )
    if not item:
        return jsonify({'error': 'History item not found'}), 404

    db.session.delete(item)
    db.session.commit()
    return jsonify({'success': True})


def _top_k(probabilities, k=5, names=None):
    """Top-k classes as [{'class_name', 'class_index', 'confidence'}]."""
    import torch
    names = names if names is not None else current_app.config['CLASS_NAMES']
    values, indices = torch.topk(probabilities[0], k=min(k, probabilities.shape[1]))
    return [{'class_name': names[i], 'class_index': int(i),
             'confidence': round(float(v) * 100, 2)}
            for v, i in zip(values.tolist(), indices.tolist())]


def allowed_file(filename):
    """Check if file has allowed extension."""
    return '.' in filename and \
           filename.rsplit('.', 1)[1].lower() in current_app.config['ALLOWED_EXTENSIONS']


@prediction_bp.route('/')
def index():
    """Public landing page; authenticated users go to their Home page."""
    if current_user.is_authenticated:
        return redirect(url_for('prediction.home'))
    return render_template('landing.html')


@prediction_bp.route('/home')
@login_required
def home():
    """Home page for logged-in users: quick actions and recent activity."""
    return render_template('home.html')


@prediction_bp.route('/learn')
def learn():
    """Learn page: the 46 scene classes, the XAI methods and how to read them."""
    return render_template('learn.html')


@prediction_bp.route('/dashboard')
@login_required
def dashboard():
    """Dashboard: charts of the user's saved predictions."""
    return render_template('dashboard.html')


@prediction_bp.route('/api/dashboard', methods=['GET'])
@login_required
def dashboard_data():
    """Statistics for the dashboard, from the user's saved history
    (the latest 30 predictions; see _save_history)."""
    items = (
        db.session.query(PredictionHistory)
        .filter(PredictionHistory.user_id == current_user.id)
        .order_by(PredictionHistory.created_at.asc())
        .all()
    )
    total = len(items)
    confidences = [float(i.confidence) for i in items]

    class_counts = {}
    for i in items:
        class_counts[i.class_name] = class_counts.get(i.class_name, 0) + 1
    by_class = sorted(class_counts.items(), key=lambda kv: (-kv[1], kv[0]))

    # Confidence histogram in 10-point bins: 0-10, ..., 90-100
    bins = [0] * 10
    for c in confidences:
        bins[min(int(c // 10), 9)] += 1

    per_day = {}
    for i in items:
        day = i.created_at.date().isoformat()
        per_day[day] = per_day.get(day, 0) + 1

    return jsonify({
        'success': True,
        'total': total,
        'unique_classes': len(class_counts),
        'avg_confidence': round(sum(confidences) / total, 2) if total else None,
        'high_confidence': sum(1 for c in confidences if c >= 80),
        'by_class': [{'class_name': k, 'count': v} for k, v in by_class],
        'confidence_bins': [{'range': f'{b * 10}-{b * 10 + 10}', 'count': n}
                            for b, n in enumerate(bins)],
        'per_day': [{'date': d, 'count': n} for d, n in sorted(per_day.items())],
        'items': [{'class_name': i.class_name,
                   'confidence': round(float(i.confidence), 2),
                   'created_at': i.created_at.isoformat() + 'Z'}
                  for i in items],
        'recent': [{'class_name': i.class_name,
                    'confidence': round(float(i.confidence), 2),
                    'created_at': i.created_at.isoformat() + 'Z'}
                   for i in items[-10:]],
        'is_researcher': current_user.is_researcher,
        'email': current_user.email,
    })


@prediction_bp.route('/classify')
@login_required
def single():
    """Render single image classification page."""
    return render_template('prediction/single.html')


@prediction_bp.route('/batch')
@login_required
def batch():
    """Render batch classification page."""
    return render_template('prediction/batch.html')


@prediction_bp.route('/api/classify', methods=['POST'])
@login_required
def classify_image():
    """API endpoint for single image classification with XAI."""
    # Ensure model is loaded
    try:
        model, device = get_model()
    except Exception as e:
        return jsonify({'error': f'Model not loaded: {str(e)}'}), 500

    # Check for file
    if 'file' not in request.files:
        return jsonify({'error': 'No file uploaded'}), 400

    file = request.files['file']

    if file.filename == '':
        return jsonify({'error': 'No file selected'}), 400

    if not allowed_file(file.filename):
        return jsonify({'error': 'Invalid file type. Allowed: jpg, jpeg, png'}), 400

    try:
        # Validate file size and format
        validation_result = validate_file(file)
        if not validation_result['valid']:
            return jsonify({'error': validation_result['error']}), 400

        # Open and preprocess image
        image = Image.open(file.stream).convert('RGB')
        original_image = image.copy()

        # Preprocess for model
        input_tensor = preprocess_image(image)

        # Run inference
        import torch
        with torch.no_grad():
            input_tensor = input_tensor.to(device)
            outputs = model(input_tensor)
            probabilities = torch.nn.functional.softmax(outputs, dim=1)
            confidence, predicted = torch.max(probabilities, 1)

        class_idx = predicted.item()
        confidence_score = confidence.item()
        class_name = current_app.config['CLASS_NAMES'][class_idx]
        top5 = _top_k(probabilities)

        _save_history(current_user.id, class_name, class_idx, confidence_score, original_image)

        # General users get the classification only (no explainability)
        if not current_user.is_researcher:
            return jsonify({
                'success': True,
                'class_name': class_name,
                'class_index': class_idx,
                'confidence': round(confidence_score * 100, 2),
                'top5': top5,
                'xai': None,
                'xai_available': False,
            })

        # Generate the XAI heatmaps
        from app.explainability.xai import generate_all_xai

        original_np = np.array(original_image.resize(
            (current_app.config['IMAGE_SIZE'], current_app.config['IMAGE_SIZE'])
        ))

        xai_results = generate_all_xai(
            model,
            input_tensor,
            original_np,
            class_idx,
            "backbone.6",
            device=device
        )

        return jsonify({
            'success': True,
            'class_name': class_name,
            'class_index': class_idx,
            'confidence': round(confidence_score * 100, 2),
            'top5': top5,
            'xai': xai_results,
            'xai_available': True,
        })

    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({'error': f'Classification failed: {str(e)}'}), 500


@prediction_bp.route('/api/classify/stream', methods=['POST'])
@login_required
def classify_image_stream():
    """
    SSE streaming endpoint: sends JSON events one-by-one as each XAI method
    finishes.  Events:
      data: {"type": "result",   "class_name": ..., "confidence": ...}
      data: {"type": "xai",      "key": "gradcam",  "image": "<base64>"}
      data: {"type": "xai",      "key": "gradcam_plusplus", ...}
      data: {"type": "xai",      "key": "lime",  ...}
      data: {"type": "xai",      "key": "shap",  ...}
      data: {"type": "done"}
    """
    selected_keys = request.form.get('xai_methods', '').strip()
    selected_keys = [key.strip() for key in selected_keys.split(',') if key.strip()] if selected_keys else None

    try:
        model, device = get_model()
    except Exception as e:
        return jsonify({'error': f'Model not loaded: {str(e)}'}), 500

    if 'file' not in request.files:
        return jsonify({'error': 'No file uploaded'}), 400
    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'No file selected'}), 400
    if not allowed_file(file.filename):
        return jsonify({'error': 'Invalid file type'}), 400

    try:
        validation_result = validate_file(file)
        if not validation_result['valid']:
            return jsonify({'error': validation_result['error']}), 400

        image = Image.open(file.stream).convert('RGB')
        original_image = image.copy()
        input_tensor = preprocess_image(image)

        import torch
        with torch.no_grad():
            input_tensor = input_tensor.to(device)
            outputs = model(input_tensor)
            probabilities = torch.nn.functional.softmax(outputs, dim=1)
            confidence, predicted = torch.max(probabilities, 1)

        class_idx       = predicted.item()
        confidence_score = confidence.item()
        class_name      = current_app.config['CLASS_NAMES'][class_idx]
        top5            = _top_k(probabilities)

        _save_history(current_user.id, class_name, class_idx, confidence_score, original_image)

        original_np = np.array(original_image.resize(
            (current_app.config['IMAGE_SIZE'], current_app.config['IMAGE_SIZE'])
        ))

        # Snapshot everything we need inside the generator
        from app.explainability.xai import generate_xai_stream

        _model      = model
        _tensor     = input_tensor
        _orig_np    = original_np
        _class_idx  = class_idx
        _device     = device

        from app.explainability.explanations import (
            image_profile, measure_map, initial_explanation, final_explanations,
        )
        _confidence = round(confidence_score * 100, 2)
        _researcher = current_user.is_researcher

        def event_stream():
            # 1. Classification result — immediate
            xai_total = len(selected_keys) if selected_keys else 9
            yield f"data: {json.dumps({'type': 'result', 'class_name': class_name, 'class_index': class_idx, 'confidence': _confidence, 'top5': top5, 'xai_available': _researcher, 'xai_total': xai_total})}\n\n"

            # General users get the classification only (no explainability)
            if not _researcher:
                yield f"data: {json.dumps({'type': 'done'})}\n\n"
                return

            # 2. XAI images — one per event, as they finish, each with an
            #    explanation measured from its own heatmap
            profile = image_profile(_orig_np)
            measurements = {}
            for key, b64, elapsed, raw in generate_xai_stream(
                _model, _tensor, _orig_np, _class_idx, "backbone.6", device=_device,
                selected_keys=selected_keys
            ):
                try:
                    m = measure_map(raw, _orig_np, profile)
                except Exception as e:
                    print(f"[XAI] measuring {key} failed: {e}")
                    m = None
                measurements[key] = m
                explanation = initial_explanation(key, m, class_name)
                yield f"data: {json.dumps({'type': 'xai', 'key': key, 'image': b64, 'elapsed': round(elapsed, 1), 'explanation': explanation})}\n\n"

            # 3. Final explanations for all heatmaps (LLM, or measured text)
            try:
                final = final_explanations(measurements, class_name, _confidence,
                                           image=_orig_np)
                yield f"data: {json.dumps({'type': 'xai_explanations', **final})}\n\n"
            except Exception as e:
                print(f"[XAI] explanation step failed: {e}")

            # 4. Done
            yield f"data: {json.dumps({'type': 'done'})}\n\n"

        return Response(
            stream_with_context(event_stream()),
            mimetype='text/event-stream',
            headers={
                'Cache-Control': 'no-cache',
                'X-Accel-Buffering': 'no',
            }
        )

    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({'error': f'Classification failed: {str(e)}'}), 500


@prediction_bp.route('/api/batch', methods=['POST'])
@login_required
def classify_batch():
    """API endpoint for batch image classification."""
    # Ensure model is loaded
    try:
        model, device = get_model()
    except Exception as e:
        return jsonify({'error': f'Model not loaded: {str(e)}'}), 500

    # Check for files
    if 'files' not in request.files:
        return jsonify({'error': 'No files uploaded'}), 400

    files = request.files.getlist('files')

    if len(files) < 2:
        return jsonify({'error': 'Batch classification requires at least 2 images. Please add another image.'}), 400

    if len(files) > 5:
        return jsonify({'error': 'Maximum 5 images allowed'}), 400

    results = []

    for idx, file in enumerate(files):
        if file.filename == '':
            continue

        if not allowed_file(file.filename):
            results.append({
                'filename': file.filename,
                'error': 'Invalid file type'
            })
            continue

        try:
            # Validate file
            validation_result = validate_file(file)
            if not validation_result['valid']:
                results.append({
                    'filename': file.filename,
                    'error': validation_result['error']
                })
                continue

            # Open and preprocess image
            image = Image.open(file.stream).convert('RGB')
            original_image = image.copy()

            # Preprocess for model
            input_tensor = preprocess_image(image)

            # Run inference
            import torch
            with torch.no_grad():
                input_tensor = input_tensor.to(device)
                outputs = model(input_tensor)
                probabilities = torch.nn.functional.softmax(outputs, dim=1)
                confidence, predicted = torch.max(probabilities, 1)

            class_idx = predicted.item()
            confidence_score = confidence.item()
            class_name = current_app.config['CLASS_NAMES'][class_idx]

            top5 = _top_k(probabilities)

            _save_history(current_user.id, class_name, class_idx, confidence_score, original_image)

            # Convert original image to base64 for display
            buffer = BytesIO()
            original_image.save(buffer, format='PNG')
            img_base64 = base64.b64encode(buffer.getvalue()).decode('utf-8')

            results.append({
                'filename': file.filename,
                'success': True,
                'class_name': class_name,
                'class_index': class_idx,
                'confidence': round(confidence_score * 100, 2),
                'top5': top5,
                'image_base64': img_base64,
                'xai': None  # XAI not computed in batch mode for performance
            })

        except Exception as e:
            import traceback
            traceback.print_exc()
            results.append({
                'filename': file.filename,
                'error': f'Processing failed: {str(e)}'
            })

    return jsonify({
        'success': True,
        'results': results
    })


@prediction_bp.route('/api/batch/stream', methods=['POST'])
@login_required
def classify_batch_stream():
    """
    SSE streaming batch endpoint.
    Processes each image in sequence and emits events as work completes:
      data: {"type": "image_result", "index": N, "filename": ..., "class_name": ..., "confidence": ..., "top5": [...], "image_base64": ...}
      data: {"type": "xai",          "index": N, "key": "lime", "image": "<base64>", "elapsed": 3.2}
      ...
      data: {"type": "image_error",  "index": N, "filename": ..., "error": ...}
      data: {"type": "done"}
    """
    selected_keys = request.form.get('xai_methods', '').strip()
    selected_keys = [key.strip() for key in selected_keys.split(',') if key.strip()] if selected_keys else None

    try:
        model, device = get_model()
    except Exception as e:
        return jsonify({'error': f'Model not loaded: {str(e)}'}), 500

    if 'files' not in request.files:
        return jsonify({'error': 'No files uploaded'}), 400

    files = request.files.getlist('files')
    if len(files) < 2:
        return jsonify({'error': 'Batch classification requires at least 2 images. Please add another image.'}), 400
    if len(files) > 5:
        return jsonify({'error': 'Maximum 5 images allowed'}), 400

    # Pre-read all file bytes into memory before streaming starts
    # (Flask request context is not available inside the generator on some setups)
    file_records = []
    for file in files:
        if file.filename == '':
            continue
        if not allowed_file(file.filename):
            file_records.append({'filename': file.filename, 'error': 'Invalid file type'})
            continue
        validation_result = validate_file(file)
        if not validation_result['valid']:
            file_records.append({'filename': file.filename, 'error': validation_result['error']})
            continue
        try:
            image = Image.open(file.stream).convert('RGB')
            file_records.append({'filename': file.filename, 'image': image})
        except Exception as e:
            file_records.append({'filename': file.filename, 'error': f'Could not open image: {e}'})

    _model  = model
    _device = device
    _size   = current_app.config['IMAGE_SIZE']
    _names  = current_app.config['CLASS_NAMES']
    _uid    = current_user.id
    _researcher = current_user.is_researcher   # general users: no explainability

    def event_stream():
        import torch
        from app.explainability.xai import generate_xai_stream
        from app.explainability.explanations import (
            image_profile, measure_map, initial_explanation, final_explanations,
        )

        # ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        # PASS 1 — classify every image; emit image_result
        #          events immediately so ALL cards appear fast.
        # ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        xai_queue = []   # (idx, input_tensor, original_np, class_idx)

        for idx, fd in enumerate(file_records):
            if 'error' in fd:
                yield f"data: {json.dumps({'type': 'image_error', 'index': idx, 'filename': fd['filename'], 'error': fd['error']})}\n\n"
                continue

            try:
                original_image = fd['image'].copy()
                input_tensor   = preprocess_image(fd['image'])

                with torch.no_grad():
                    t       = input_tensor.to(_device)
                    outputs = _model(t)
                    probs   = torch.nn.functional.softmax(outputs, dim=1)
                    confidence, predicted = torch.max(probs, 1)

                class_idx        = predicted.item()
                confidence_score = confidence.item()
                class_name       = _names[class_idx]
                top5             = _top_k(probs, names=_names)

                _save_history(_uid, class_name, class_idx, confidence_score, original_image)

                buf = BytesIO()
                original_image.save(buf, format='JPEG', quality=82, optimize=True)
                img_b64 = base64.b64encode(buf.getvalue()).decode('utf-8')

                # emit classification immediately ──────────────────────────
                yield f"data: {json.dumps({'type': 'image_result', 'index': idx, 'filename': fd['filename'], 'class_name': class_name, 'class_index': class_idx, 'confidence': round(confidence_score * 100, 2), 'top5': top5, 'image_base64': img_b64, 'xai_available': _researcher})}\n\n"

                if not _researcher:
                    continue

                # queue for XAI pass
                original_np = np.array(original_image.resize((_size, _size)))
                xai_queue.append((idx, input_tensor.to(_device), original_np, class_idx,
                                  class_name, round(confidence_score * 100, 2)))

            except Exception as e:
                import traceback
                traceback.print_exc()
                yield f"data: {json.dumps({'type': 'image_error', 'index': idx, 'filename': fd.get('filename', '?'), 'error': str(e)})}\n\n"

        # ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        # PASS 2 — stream XAI for each image one-by-one.
        #          By now all image cards are visible on screen.
        # ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        # The LLM explanation for an image runs in the background while the
        # next image's heatmaps are computed.
        llm_pool = ThreadPoolExecutor(max_workers=2)
        pending = []   # (idx, future)

        def finished_explanations(wait=False):
            for item in list(pending):
                idx_, fut = item
                if not (wait or fut.done()):
                    continue
                pending.remove(item)
                try:
                    result = fut.result()
                except Exception as e:
                    print(f"[XAI] explanation step failed: {e}")
                    continue
                yield f"data: {json.dumps({'type': 'xai_explanations', 'index': idx_, **result})}\n\n"

        try:
            for idx, tensor, orig_np, class_idx, class_name, conf_pct in xai_queue:
                profile = image_profile(orig_np)
                measurements = {}
                try:
                    for key, b64, elapsed, raw in generate_xai_stream(
                        _model, tensor, orig_np,
                        class_idx, "backbone.6", device=_device,
                        selected_keys=selected_keys
                    ):
                        try:
                            m = measure_map(raw, orig_np, profile)
                        except Exception as e:
                            print(f"[XAI] measuring {key} failed: {e}")
                            m = None
                        measurements[key] = m
                        explanation = initial_explanation(key, m, class_name)
                        yield f"data: {json.dumps({'type': 'xai', 'index': idx, 'key': key, 'image': b64, 'elapsed': round(elapsed, 1), 'explanation': explanation})}\n\n"
                        yield from finished_explanations()

                    pending.append((idx, llm_pool.submit(
                        final_explanations, measurements, class_name, conf_pct,
                        image=orig_np
                    )))
                except Exception as e:
                    import traceback
                    traceback.print_exc()
                    yield f"data: {json.dumps({'type': 'xai_error', 'index': idx, 'error': str(e)})}\n\n"

            yield from finished_explanations(wait=True)
        finally:
            llm_pool.shutdown(wait=False)

        yield f"data: {json.dumps({'type': 'done'})}\n\n"

    return Response(
        stream_with_context(event_stream()),
        mimetype='text/event-stream',
        headers={
            'Cache-Control': 'no-cache',
            'X-Accel-Buffering': 'no',
        }
    )
