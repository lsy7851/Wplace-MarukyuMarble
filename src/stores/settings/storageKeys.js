/**
 * Settings Storage Keys and Defaults
 *
 * Shared constants for all settings sub-modules.
 * Storage keys use 'mm' prefix (Marukyu Marble).
 */

import { CANVAS_TILE_LIMIT, CROSSHAIR_RADIUS } from '@/utils/renderingOptions.js';

const KEY_PREFIX = 'mm';

export const STORAGE_KEYS = {
  // Crosshair settings
  CROSSHAIR_COLOR: `${KEY_PREFIX}CrosshairColor`,
  CROSSHAIR_SHAPE: `${KEY_PREFIX}CrosshairShape`,
  CROSSHAIR_OVER_ART: `${KEY_PREFIX}CrosshairOverArt`,
  CROSSHAIR_BORDER: `${KEY_PREFIX}CrosshairBorder`,
  CROSSHAIR_ENHANCED_SIZE: `${KEY_PREFIX}CrosshairEnhancedSize`,
  CROSSHAIR_RADIUS: `${KEY_PREFIX}CrosshairRadius`,

  // UI settings
  MINI_TRACKER_ENABLED: `${KEY_PREFIX}MiniTrackerEnabled`,
  TOP_BAR_ENABLED: `${KEY_PREFIX}TopBarEnabled`,
  COLLAPSE_MIN_ENABLED: `${KEY_PREFIX}CollapseMinEnabled`,
  MOBILE_MODE: `${KEY_PREFIX}MobileMode`,
  DRAG_MODE: `${KEY_PREFIX}DragMode`,

  // Visibility settings
  LANGUAGE: `${KEY_PREFIX}Language`,
  SHOW_ACCOUNT_DETAILS: `${KEY_PREFIX}ShowAccountDetails`,
  SHOW_INFORMATION_HEADER: `${KEY_PREFIX}ShowInformationHeader`,
  SHOW_TEMPLATE_HEADER: `${KEY_PREFIX}ShowTemplateHeader`,
  SHOW_USERNAME: `${KEY_PREFIX}ShowUsername`,
  SHOW_DROPLETS: `${KEY_PREFIX}ShowDroplets`,
  SHOW_NEXT_LEVEL: `${KEY_PREFIX}ShowNextLevel`,
  SHOW_FULL_CHARGE: `${KEY_PREFIX}ShowFullCharge`,
  SHOW_COLOR_MENU: `${KEY_PREFIX}ShowColorMenu`,
  SHOW_LEFT_ON_COLOR: `${KEY_PREFIX}ShowLeftOnColor`,
  DEBUG_LOGGING_ENABLED: `${KEY_PREFIX}DebugLoggingEnabled`,
  COLOR_MENU_HEIGHT: `${KEY_PREFIX}ColorMenuHeight`,

  // Performance settings
  TILE_REFRESH_PAUSED: `${KEY_PREFIX}TileRefreshPaused`,
  SMART_CACHE_ENABLED: `${KEY_PREFIX}SmartCacheEnabled`,
  SMART_DETECTION_ENABLED: `${KEY_PREFIX}SmartDetectionEnabled`,
  TEMPLATE_RENDER_MODE: `${KEY_PREFIX}TemplateRenderMode`,
  TEMPLATE_RENDERER: `${KEY_PREFIX}TemplateRenderer`,
  CANVAS_TILE_LIMIT: `${KEY_PREFIX}CanvasTileLimit`,

  // Wrong color settings
  ENHANCE_WRONG_COLORS: `${KEY_PREFIX}EnhanceWrongColors`,

  // Error map settings
  ERROR_MAP_ENABLED: `${KEY_PREFIX}ErrorMapEnabled`,
  SHOW_WRONG_PIXELS: `${KEY_PREFIX}ShowWrongPixels`,
  SHOW_CORRECT_PIXELS: `${KEY_PREFIX}ShowCorrectPixels`,
  SHOW_UNPAINTED_AS_WRONG: `${KEY_PREFIX}ShowUnpaintedAsWrong`,

  // Navigation settings
  NAVIGATION_METHOD: `${KEY_PREFIX}NavigationMethod`,

  // Sorting settings
  TEMPLATE_COLOR_SORT: `${KEY_PREFIX}TemplateColorSort`,
  COMPACT_SORT: `${KEY_PREFIX}CompactSort`,
};

export const FILTER_KEYS = {
  excludedColors: 'mmExcludedColors',
  viewMode: 'mmViewPreference',
  sortMode: 'mmSortPreference',
  compactCollapsed: 'mmCompactCollapsed',
  includeWrongPixels: 'mmIncludeWrongColors',
};

export const CROSSHAIR_COLORS = [
  { name: 'Red', rgb: [255, 0, 0], alpha: 255 },
  { name: 'Blue', rgb: [64, 147, 228], alpha: 255 },
  { name: 'Green', rgb: [0, 255, 0], alpha: 255 },
  { name: 'Purple', rgb: [170, 56, 185], alpha: 255 },
  { name: 'Yellow', rgb: [249, 221, 59], alpha: 255 },
  { name: 'Orange', rgb: [255, 127, 39], alpha: 255 },
  { name: 'Cyan', rgb: [96, 247, 242], alpha: 255 },
  { name: 'Pink', rgb: [236, 31, 128], alpha: 255 },
];

export const DEFAULTS = {
  // Crosshair
  crosshairColor: {
    name: 'Red',
    rgb: [255, 0, 0],
    alpha: 255,
  },
  crosshairShape: 'cross',
  crosshairBorder: false,
  crosshairOverArt: false,
  crosshairEnhancedSize: false,
  crosshairRadius: CROSSHAIR_RADIUS.default,

  // UI
  miniTrackerEnabled: true,
  topBarEnabled: false,
  collapseMinEnabled: true,
  mobileMode: false,
  dragMode: true,

  // Visibility
  showAccountDetails: true,
  showInformationHeader: true,
  showTemplateHeader: true,
  showUsername: true,
  showDroplets: true,
  showNextLevel: true,
  showFullCharge: true,
  showColorMenu: true,
  showLeftOnColor: true,
  debugLoggingEnabled: false,
  colorMenuHeight: null, // Follow the viewport until the user resizes the list.

  // Performance
  tileRefreshPaused: false,
  smartCacheEnabled: true,
  smartDetectionEnabled: true,
  templateRenderMode: 'auto',
  templateRenderer: 'canvas',
  canvasTileLimit: CANVAS_TILE_LIMIT.default,

  // Wrong color settings
  enhanceWrongColors: false,

  // Error map settings
  errorMapEnabled: false,
  showWrongPixels: true,
  showCorrectPixels: true,
  showUnpaintedAsWrong: false,

  // Navigation
  navigationMethod: 'flyto',

  // Sorting
  templateColorSort: 'default',
  compactSort: 'default',
};
