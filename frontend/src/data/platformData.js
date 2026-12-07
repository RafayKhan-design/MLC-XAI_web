// Original Earth satellite image from templates/landing.html (the Unsplash
// photo the Flask landing page used). To ship it with the app instead of
// hot-linking, save the file as src/assets/earth-satellite.jpg (.jpeg/.webp/
// .png also work). It is picked up automatically at build time; otherwise the
// original remote URL below is used.
const EARTH_REMOTE =
  'https://images.unsplash.com/photo-1446776653964-20c1d3a81b06?w=1200&h=800&fit=crop';
const localEarth = import.meta.glob('../assets/earth-satellite.{jpg,jpeg,webp,png}', {
  eager: true,
  query: '?url',
  import: 'default',
});
export const EARTH_SATELLITE_BG = Object.values(localEarth)[0] || EARTH_REMOTE;

// Secondary showcase imagery from the original landing & Figma templates
export const EARTH_ORBIT_BG =
  'https://images.unsplash.com/photo-1446776877081-d282a0f896e2?w=1200&h=800&fit=crop';

export const FOREST_CANOPY_IMG =
  'https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=900&q=85';

// Exact 46 MLRSNet classes from app/config.py
export const CLASS_NAMES = [
  'airplane',
  'airport',
  'bareland',
  'baseball_diamond',
  'basketball_court',
  'beach',
  'bridge',
  'chaparral',
  'cloud',
  'commercial_area',
  'dense_residential_area',
  'desert',
  'eroded_farmland',
  'farmland',
  'forest',
  'freeway',
  'golf_course',
  'ground_track_field',
  'harbor_port',
  'industrial_area',
  'intersection',
  'island',
  'lake',
  'meadow',
  'mobile_home_park',
  'mountain',
  'overpass',
  'park',
  'parking_lot',
  'parkway',
  'railway',
  'railway_station',
  'river',
  'roundabout',
  'shipping_yard',
  'snowberg',
  'sparse_residential_area',
  'stadium',
  'storage_tank',
  'swimmimg_pool',
  'tennis_court',
  'terrace',
  'transmission_tower',
  'vegetable_greenhouse',
  'wetland',
  'wind_turbine',
];

// Exact 9 XAI methods in backend execution order (single.html, batch.js, explanations.py)
export const XAI_METHODS = [
  {
    key: 'saliency',
    label: 'Saliency Map',
    category: 'Gradient',
    description: 'Highlights pixels to which the prediction is most sensitive.',
    what: 'Measures how much the predicted score changes if each pixel changes slightly.',
    howToRead:
      'Bright pixels are the ones the prediction is most sensitive to. Expect sharp, fine-grained edges.',
  },
  {
    key: 'gradient_input',
    label: 'Gradient × Input',
    category: 'Gradient',
    description: 'Weights input pixels by their prediction gradients.',
    what: 'Multiplies the gradient by the pixel value, so bright, influential pixels stand out.',
    howToRead:
      'Bright regions contributed most; dark areas barely mattered. Cleaner than plain saliency.',
  },
  {
    key: 'deeplift',
    label: 'DeepLIFT',
    category: 'Attribution',
    description: 'Examines feature contributions relative to a blurred reference input.',
    what: 'Compares activations of the image to a neutral baseline and distributes the difference to pixels.',
    howToRead:
      'Warm colours pushed the model towards its answer relative to a neutral baseline.',
  },
  {
    key: 'integrated_gradients',
    label: 'Integrated Gradients',
    category: 'Attribution',
    description: 'Accumulates gradients along a path from a baseline to the input.',
    what: 'Integrates gradients along a straight path from a black baseline image to the input.',
    howToRead:
      'Smoother and more faithful than saliency; highlighted areas represent cumulative evidence.',
  },
  {
    key: 'smoothgrad',
    label: 'SmoothGrad',
    category: 'Gradient',
    description: 'Averages noisy gradient samples to reduce visual noise.',
    what: 'Averages saliency over noisy copies of the image to suppress isolated speckles.',
    howToRead:
      'Look for stable, coherent regions rather than noisy single-pixel artifacts.',
  },
  {
    key: 'shap',
    label: 'SHAP',
    category: 'Game theory',
    description:
      'Estimates feature contributions. The CPU path may fall back to Integrated Gradients.',
    what: "Estimates each region's fair share of the prediction using Shapley values.",
    howToRead:
      'Red areas support the predicted class; blue areas argue against it.',
  },
  {
    key: 'score_cam',
    label: 'Score-CAM',
    category: 'Activation map',
    description: 'Uses activation maps and forward scores to highlight relevant regions.',
    what: "Weights the network's deep feature maps by how much each raises the class score without gradients.",
    howToRead:
      'A coarse heat overlay highlighting the primary objects or textures defining the scene.',
  },
  {
    key: 'occlusion',
    label: 'Occlusion',
    category: 'Perturbation',
    description: 'Measures prediction changes when image regions are obscured.',
    what: 'Slides an occluding patch across the image and records confidence drops.',
    howToRead:
      'Hot spots indicate regions where hiding image content hurts prediction confidence most.',
  },
  {
    key: 'lime',
    label: 'LIME',
    category: 'Perturbation',
    description: 'Explains local behavior through perturbed image regions.',
    what: 'Fits a local surrogate model over randomly masked superpixel perturbations.',
    howToRead:
      'Highlighted superpixel segments best explain the predicted land-cover class.',
  },
];

export const XAI_LABELS = Object.fromEntries(
  XAI_METHODS.map((m) => [m.key, m.label])
);

export const PLATFORM_METRICS = [
  {
    value: '46',
    suffix: '',
    label: 'Land-cover classes',
    sub: 'MLRSNet multiclass recognition',
    icon: 'layers',
  },
  {
    value: '98.37',
    suffix: '%',
    label: 'Validation accuracy',
    sub: 'Best validation result',
    icon: 'target',
  },
  {
    value: '98.47',
    suffix: '%',
    label: 'Evaluation accuracy',
    sub: 'EFGH-Net',
    icon: 'chart',
  },
  {
    value: '9',
    suffix: '',
    label: 'Explainability methods',
    sub: 'Explore model reasoning',
    icon: 'scan',
  },
];

export const ARCHITECTURE_STAGES = [
  'Input image (224×224)',
  'ImageNet Normalization',
  'EfficientNet-B3 Backbone',
  'ASGR2D · DDFSG2D · HMCA2D',
  '46-class Softmax Head',
  '9 XAI Attributions',
];

export const USE_CASES = [
  {
    title: 'Urban Planning',
    description: 'Analyze city sprawl, freeways, residential density, and infrastructure.',
    image:
      'https://images.unsplash.com/photo-1480714378408-67cf0d13bc1b?w=900&h=600&fit=crop',
  },
  {
    title: 'Agricultural Monitoring',
    description: 'Track farmland, terraced fields, greenhouses, and land-use change.',
    image:
      'https://images.unsplash.com/photo-1574943320219-553eb213f72d?w=900&h=600&fit=crop',
  },
  {
    title: 'Environmental Conservation',
    description: 'Monitor forests, wetlands, rivers, and coastal ecosystems over time.',
    image:
      'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=900&h=600&fit=crop',
  },
  {
    title: 'Maritime & Logistics',
    description: 'Identify harbor ports, shipping yards, bridges, and airport hubs.',
    image:
      'https://images.unsplash.com/photo-1449844908441-8829872d2607?w=900&h=600&fit=crop',
  },
];

export function formatClassName(name) {
  return String(name || '').replace(/_/g, ' ');
}

export function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(2)} MB`;
}
