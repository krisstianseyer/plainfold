import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { confirm as confirmDialog, open as openDialog } from "@tauri-apps/plugin-dialog";

import { api } from "./api.ts";
import {
  DEFAULT_COLOR_SETTINGS,
  appendColorMenu,
  applySectionColors,
  closeColorMenu,
  configureColors,
  decorateLabel,
  decorateRepository,
  decorateTreeEntry,
  normalizeColorSettings,
  renderColorSettings,
} from "./colors.ts";
import { createEditor } from "./editor.ts";
import type { EditorHandle } from "./editor.ts";
import {
  FEATURE_CATEGORIES,
  FEATURE_CATEGORY_ORDER,
  FEATURE_GROUPS,
  controlsForGroup,
  featureEnabled,
  groupOf,
} from "./features.ts";
import type { FeatureControl } from "./features.ts";
import {
  configureRepositories,
  limitRepositoryEntries,
  normalizeRepositoryEntries,
  reconcileRepositoryEntries,
  repositories,
  repositoryEntryIsActive,
  repositoryLastAfterRemoval,
} from "./repositories.ts";
import {
  UPDATE_OWNER,
  UPDATE_REPO,
  checkForUpdate,
  dismissUpdate,
  isAllowedReleaseUrl,
  isUpdateDismissed,
  maybeCheckForUpdate,
  readLastChecked,
  recordUpdateCheck,
  updateInactiveStatus,
  updateSourceConfigured,
  updateSourceLabel,
} from "./updater.ts";
import {
  basename,
  contentChangedSince,
  countFiles,
  countFolders,
  filterTree,
  filterTreeByQuery,
  findNode,
  flattenTree,
  formatBytes,
  formatDate,
  isPathWithin,
  parentOf,
} from "./tree-utils.ts";
import type {
  DesktopShortcutStatus,
  Eol,
  FileRead,
  RepositoryEntry,
  RepositoryInfo,
  SearchHit,
  Settings,
  Snapshot,
  TagCount,
  TreeNode,
  UndoState,
} from "./types.ts";

/**
 * Element lookup. The ids are fixed by index.html: a trailing `!` marks the
 * elements the existing code already assumes are present, while unmarked
 * entries stay nullable because their call sites guard them with `?.`.
 */
const $ = <T extends HTMLElement = HTMLElement>(id: string): T | null =>
  document.getElementById(id) as T | null;

const els = {
  sidebarToggle: $<HTMLButtonElement>("sidebar-toggle"),
  sidebarOpenRepository: $<HTMLButtonElement>("sidebar-open-repository"),
  sidebarAddRepository: $<HTMLButtonElement>("sidebar-add-repository"),
  sidebarMore: $<HTMLButtonElement>("sidebar-more"),
  menuApplication: $<HTMLButtonElement>("menu-application")!,
  applicationMenu: $("application-menu")!,
  menuEdit: $<HTMLButtonElement>("menu-edit")!,
  editMenu: $("edit-menu")!,
  menuOpenRepository: $<HTMLButtonElement>("menu-open-repository"),
  menuSave: $<HTMLButtonElement>("menu-save"),
  menuCloseFile: $<HTMLButtonElement>("menu-close-file"),
  menuSettings: $<HTMLButtonElement>("menu-settings"),
  menuQuit: $<HTMLButtonElement>("menu-quit"),
  menuWrap: $<HTMLButtonElement>("menu-wrap"),
  emptyOpen: $<HTMLButtonElement>("empty-open")!,
  emptySecondary: $<HTMLButtonElement>("empty-secondary"),
  emptyState: $("empty-state")!,
  emptyTitle: document.querySelector<HTMLElement>("#empty-state h1")!,
  emptyCopy: document.querySelector<HTMLElement>("#empty-state p")!,
  search: $<HTMLInputElement>("search")!,
  sidebarSearchSlot: $("sidebar-search-slot")!,
  contentSearchSlot: $("content-search-slot")!,
  pinnedList: $("pinned-list")!,
  recentList: $("recent-list")!,
  repositoryList: $("repository-list")!,
  welcomeRepositories: $("welcome-repositories")!,
  updateBanner: $("update-banner"),
  updateBannerText: $("update-banner-text")!,
  updateBannerNotes: $<HTMLButtonElement>("update-banner-notes"),
  updateBannerDismiss: $<HTMLButtonElement>("update-banner-dismiss"),
  tree: $("tree")!,
  treeFilter: $<HTMLInputElement>("tree-filter")!,
  treeEmpty: $("tree-empty")!,
  rootDropZone: $("root-drop-zone")!,
  tagFilter: $("tag-filter")!,
  sortAlpha: $<HTMLButtonElement>("sort-alpha")!,
  newFile: $<HTMLButtonElement>("new-file")!,
  newFolder: $<HTMLButtonElement>("new-folder")!,
  repositoryLabel: $("repository-label")!,
  windowMinimize: $<HTMLButtonElement>("window-minimize"),
  windowMaximize: $<HTMLButtonElement>("window-maximize"),
  windowClose: $<HTMLButtonElement>("window-close"),
  statusMessage: $("status-message")!,
  layout: document.querySelector<HTMLElement>(".layout")!,
  paneResizer: $("pane-resizer")!,
  workspace: document.querySelector<HTMLElement>(".workspace"),
  sidebar: document.querySelector<HTMLElement>(".sidebar")!,
  editorPane: $("editor-pane")!,
  fileName: $("file-name")!,
  fileNameClose: $<HTMLButtonElement>("file-name-close")!,
  fileGlyph: $("file-glyph")!,
  filePathTip: $("file-path-tip")!,
  fileTags: $("file-tags")!,
  wrapToggle: $<HTMLButtonElement>("wrap-toggle")!,
  saveButton: $<HTMLButtonElement>("save-button")!,
  closeFile: $<HTMLButtonElement>("close-file")!,
  repoLoading: $("repo-loading")!,
  repoLoadingTitle: $("repo-loading-title")!,
  repoLoadingCopy: $("repo-loading-copy")!,
  editor: $("editor")!,
  notice: $("notice")!,
  noticeText: $("notice-text")!,
  noticeClose: $<HTMLButtonElement>("notice-close")!,
  appVersion: $("app-version")!,
  repoLink: $("repo-link"),
  supportLink: $<HTMLButtonElement>("support-link"),
  toast: $("toast"),
  statusLeft: $("status-left")!,
  statusRight: $("status-right")!,
  settingLayoutMenuTitlebar: $<HTMLInputElement>("setting-layout-menu-titlebar"),
  settingLayoutStatusbar: $<HTMLInputElement>("setting-layout-statusbar"),
  settingLayoutFileActions: $<HTMLInputElement>("setting-layout-file-actions"),
  settingLayoutPreset: $<HTMLButtonElement>("setting-layout-preset"),
  searchResults: $("search-results")!,
  resultsList: $("results-list")!,
  resultsEmpty: $("results-empty")!,
  closeResults: $<HTMLButtonElement>("close-results")!,
  contextMenu: $("context-menu")!,
  limitDialog: $<HTMLDialogElement>("limit-dialog")!,
  limitForm: $<HTMLFormElement>("limit-form")!,
  limitTitle: $("limit-title")!,
  limitCopy: $("limit-copy")!,
  limitInput: $<HTMLInputElement>("limit-input")!,
  limitError: $("limit-error")!,
  limitSubmit: $("limit-submit")!,
  limitCancel: $<HTMLButtonElement>("limit-cancel")!,
  promptDialog: $<HTMLDialogElement>("prompt-dialog")!,
  promptForm: $<HTMLFormElement>("prompt-form")!,
  promptTitle: $("prompt-title")!,
  promptCopy: $("prompt-copy")!,
  promptLabel: $("prompt-label")!,
  promptInput: $<HTMLInputElement>("prompt-input")!,
  promptError: $("prompt-error")!,
  promptSubmit: $("prompt-submit")!,
  promptCancel: $<HTMLButtonElement>("prompt-cancel")!,
  tagsDialog: $<HTMLDialogElement>("tags-dialog")!,
  tagsForm: $<HTMLFormElement>("tags-form")!,
  tagsInput: $<HTMLInputElement>("tags-input")!,
  tagsError: $("tags-error")!,
  tagsCancel: $<HTMLButtonElement>("tags-cancel")!,
  unsavedDialog: $<HTMLDialogElement>("unsaved-dialog")!,
  unsavedCopy: $("unsaved-copy")!,
  unsavedSave: $<HTMLButtonElement>("unsaved-save")!,
  revisionsDialog: $<HTMLDialogElement>("revisions-dialog")!,
  revisionsCopy: $("revisions-copy")!,
  revisionsList: $("revisions-list")!,
  revisionsEmpty: $("revisions-empty")!,
  revisionsClose: $<HTMLButtonElement>("revisions-close")!,
  propertiesDialog: $<HTMLDialogElement>("properties-dialog")!,
  propertiesList: $("properties-list")!,
  settingsDialog: $<HTMLDialogElement>("settings-dialog")!,
  settingsSearch: $<HTMLInputElement>("settings-search")!,
  settingsClose: $<HTMLButtonElement>("settings-close")!,
  settingsSaved: $("settings-saved")!,
  settingsNoMatch: $("settings-no-match"),
  settingTheme: $<HTMLSelectElement>("setting-theme"),
  settingAccent: $<HTMLSelectElement>("setting-accent"),
  settingContentBackground: $<HTMLSelectElement>("setting-content-background"),
  settingFontFamily: $<HTMLInputElement>("setting-font-family"),
  settingFontSize: $<HTMLInputElement>("setting-font-size"),
  settingTabWidth: $<HTMLInputElement>("setting-tab-width"),
  settingPinnedLimit: $<HTMLInputElement>("setting-pinned-limit"),
  settingRecentLimit: $<HTMLInputElement>("setting-recent-limit"),
  pinnedTitle: $("pinned-title")!,
  recentTitle: $("recent-title")!,
  settingAutosaveEnabled: $<HTMLInputElement>("setting-autosave-enabled"),
  settingAutosaveIdle: $<HTMLInputElement>("setting-autosave-idle"),
  settingAutosaveUnit: $<HTMLSelectElement>("setting-autosave-unit"),
  settingRevisionHourly: $<HTMLInputElement>("setting-revision-hourly"),
  settingRevisionDaily: $<HTMLInputElement>("setting-revision-daily"),
  settingRevisionWeekly: $<HTMLInputElement>("setting-revision-weekly"),
  settingRevisionMonthly: $<HTMLInputElement>("setting-revision-monthly"),
  settingRevisionYearly: $<HTMLInputElement>("setting-revision-yearly"),
  settingSort: $<HTMLSelectElement>("setting-sort"),
  settingDefaultRepository: $<HTMLInputElement>("setting-default-repository")!,
  settingRecentRepositoryLimit: $<HTMLInputElement>("setting-recent-repository-limit"),
  chooseDefaultRepository: $<HTMLButtonElement>("choose-default-repository")!,
  useCurrentRepository: $<HTMLButtonElement>("use-current-repository")!,
  clearDefaultRepository: $<HTMLButtonElement>("clear-default-repository")!,
  settingsRepositoriesList: $("settings-repositories-list")!,
  settingUpdateStatus: $("setting-update-status"),
  settingUpdateSource: $("setting-update-source"),
  settingUpdateVersions: $("setting-update-versions"),
  settingUpdateLastChecked: $("setting-update-last-checked"),
  settingUpdateCheck: $<HTMLButtonElement>("setting-update-check"),
  settingsUpdateAutocheck: $("settings-update-autocheck"),
  settingsFeatures: $("settings-features"),
  settingsSearchInfo: $("settings-search-info"),
  settingsSearchFeatureState: $("settings-search-feature-state"),
  searchRescan: $<HTMLButtonElement>("search-rescan"),
  maintenanceRescan: $<HTMLButtonElement>("maintenance-rescan"),
  maintenanceClearRecents: $<HTMLButtonElement>("maintenance-clear-recents"),
  maintenanceResetAll: $<HTMLButtonElement>("maintenance-reset-all"),
  settingsAboutVersion: $("settings-about-version"),
  settingsAboutSource: $("settings-about-source"),
  settingsAboutGithub: $("settings-about-github"),
  settingsAboutSupport: $<HTMLButtonElement>("settings-about-support"),
  settingsError: $("settings-error"),
};

const SIDEBAR_MIN = 260;
const SIDEBAR_MAX = 600;
const SIDEBAR_DEFAULT = 340;
const SIDEBAR_STORAGE_KEY = "plainfold.sidebarWidth";
const SIDEBAR_COLLAPSED_KEY = "plainfold.sidebarCollapsed";
const WRAP_STORAGE_KEY = "plainfold.wrap";

const ZOOM_MIN = 8;
const ZOOM_MAX = 48;

const ACCENT_AREAS: string[] = [
  "titlebar",
  "fileHeader",
  "statusbar",
  "sidebar",
  "controls",
  "editor",
];

const ACCENT_AREA_ATTRIBUTES: Record<string, string> = {
  titlebar: "accentTitlebar",
  fileHeader: "accentFileheader",
  statusbar: "accentStatusbar",
  sidebar: "accentSidebar",
  controls: "accentControls",
  editor: "accentEditor",
};

const CONTENT_BACKGROUNDS = new Set<string>([
  "theme",
  "white",
  "paper",
  "gray",
  "dark",
  "black",
]);

/** The subset of `FileRead` kept while a file is mounted in the editor. */
interface OpenFile {
  path: string;
  name: string;
  encoding: string;
  encodingLabel: string;
  eol: Eol;
  eolLabel: string;
  readOnly: boolean;
  size: number;
  modifiedMs: number;
}

/** Fields of the update banner and Settings > Updates status line. */
interface UpdateInfo {
  currentVersion: string;
  latestVersion: string | null;
  lastChecked: number | null;
  checking: boolean;
  releaseUrl: string | null;
  status: string;
}

/** A tree row being dragged, captured at dragstart. */
interface DragSource {
  path: string;
  parent: string;
  name: string;
}

/** One of the application menu trigger/panel pairs. */
interface AppMenuRoot {
  trigger: HTMLButtonElement;
  panel: HTMLElement;
}

/** Context accepted by the small section/repository color menu. */
interface ColorMenuContext {
  path?: string;
  isDir?: boolean;
  section?: string;
  repositoryPath?: string;
  repositoryName?: string;
}

/** Fields filled into the reusable name prompt. */
interface PromptNameOptions {
  title: string;
  copy: string;
  label: string;
  submit: string;
  initial: string;
  error: string;
}

/** Everything the UI controller keeps between events. */
interface UiState {
  settings: Settings;
  savedSettings: Settings;
  recentRepositoryEntries: RepositoryEntry[];
  repository: RepositoryInfo | null;
  tree: TreeNode[];
  expanded: Set<string>;
  filterCollapsed: Set<string>;
  selected: string | null;
  currentFile: OpenFile | null;
  editor: EditorHandle | null;
  dirty: boolean;
  wrap: boolean;
  tags: Map<string, string[]>;
  tagCounts: TagCount[];
  pins: string[];
  recents: string[];
  tagFilter: string | null;
  fileFilter: string;
  homeFilter: string;
  sidebarCollapsed: boolean;
  searchTimer: ReturnType<typeof setTimeout> | null;
  searchSequence: number;
  dragSource: DragSource | null;
  settingsDraftRepository: string | null;
  theme: string;
  saving: boolean;
  moving: boolean;
  autosaveTimer: ReturnType<typeof setTimeout> | null;
  autosavePaused: boolean;
  sidebarWidth: number;
  menuReturnFocus: Element | null;
  openMenu: AppMenuRoot | null;
  menuWasEditorFocused: boolean;
  menuFocusCaptured: boolean;
  pendingTreeFocus: string | null;
  // Only set by tree focus events; undefined keeps the initial selection.
  focusPath?: string;
  diskContent: string | null;
  statusTimer: ReturnType<typeof setTimeout> | null;
  undoInfo: UndoState;
  undoBusy: boolean;
  version: string;
  settingsDraftFeatures: Set<string>;
  settingsSaveTimer: ReturnType<typeof setTimeout> | null;
  settingsSaveChain: Promise<unknown>;
  settingsDirty: boolean;
  settingsRevision: number;
  editorZoomTimer: ReturnType<typeof setTimeout> | null;
  settingsSaveFailed: boolean;
  settingsClosing: boolean;
  settingsSection: string;
  settingsQuery: string;
  expandedFeatureGroups: Set<string>;
  savedIndicatorTimer: ReturnType<typeof setTimeout> | null;
  searchIndexMessage: string;
  updateInfo: UpdateInfo;
}

const DEFAULT_SETTINGS: Settings = {
  theme: "white",
  accent: "slate",
  contentBackground: "theme",
  accentAreas: [...ACCENT_AREAS],
  layoutMenuTitlebar: true,
  layoutStatusbar: false,
  layoutFileActions: false,
  fontFamily: "Consolas",
  fontSize: 14,
  defaultSort: "name",
  defaultRepository: null,
  tabWidth: 4,
  pinnedLimit: 5,
  recentLimit: 5,
  autosaveEnabled: false,
  autosaveIdleSecs: 20,
  revisionHourly: 24,
  revisionDaily: 7,
  revisionWeekly: 4,
  revisionMonthly: 12,
  revisionYearly: 100,
  desktopShortcutPrompted: false,
  disabledFeatures: [],
  recentRepositories: [],
  lastRepository: null,
  recentRepositoryLimit: 8,
  colorIcons: true,
  colorRules: [],
  colorOverrides: {},
};

const state: UiState = {
  settings: { ...DEFAULT_SETTINGS },
  // Last settings known to be written to disk, used by small popups that save
  // one value without going through the Settings dialog.
  savedSettings: { ...DEFAULT_SETTINGS },
  // Rich saved-repository entries ({ path, name, exists }) for rendering.
  // state.settings.recentRepositories stays the server-managed path list.
  recentRepositoryEntries: [],
  repository: null,
  tree: [],
  expanded: new Set(),
  filterCollapsed: new Set(),
  selected: null,
  currentFile: null,
  editor: null,
  dirty: false,
  // Word wrap is on unless the owner has turned it off; the choice is kept in
  // localStorage so it survives a restart without a settings migration.
  wrap: readWrapSetting(),
  tags: new Map(),
  tagCounts: [],
  pins: [],
  recents: [],
  tagFilter: null,
  fileFilter: "",
  homeFilter: "all",
  sidebarCollapsed: false,
  searchTimer: null,
  searchSequence: 0,
  dragSource: null,
  settingsDraftRepository: null,
  theme: "light",
  saving: false,
  moving: false,
  autosaveTimer: null,
  autosavePaused: false,
  sidebarWidth: SIDEBAR_DEFAULT,
  menuReturnFocus: null,
  openMenu: null,
  menuWasEditorFocused: false,
  menuFocusCaptured: false,
  pendingTreeFocus: null,
  // Text of the open file on disk, restored when an edit is undone.
  diskContent: null,
  statusTimer: null,
  undoInfo: { undoLabel: null, redoLabel: null },
  undoBusy: false,
  version: "",
  // Settings dialog state: a draft feature list, debounced auto-save, and
  // which panel/search is showing.
  settingsDraftFeatures: new Set(),
  settingsSaveTimer: null,
  settingsSaveChain: Promise.resolve(),
  settingsDirty: false,
  settingsRevision: 0,
  editorZoomTimer: null,
  settingsSaveFailed: false,
  settingsClosing: false,
  settingsSection: "appearance",
  settingsQuery: "",
  expandedFeatureGroups: new Set(),
  savedIndicatorTimer: null,
  searchIndexMessage: "",
  updateInfo: {
    currentVersion: "",
    latestVersion: null,
    lastChecked: null,
    checking: false,
    releaseUrl: null,
    status: "",
  },
};

const media = window.matchMedia("(prefers-color-scheme: dark)");
media.addEventListener("change", () => {
  if ((state.settings.theme ?? "system") === "system") applyTheme();
});

/**
 * True when a feature group or advanced control is enabled. Unknown ids and
 * missing settings are treated as enabled.
 */
function featureOn(id: string): boolean {
  return featureEnabled(id, state.settings.disabledFeatures);
}

/**
 * Hide every element declared with data-feature and block the corresponding
 * UI. Multiple ids may be space-separated; all of them must be enabled.
 * Data stored by disabled features (tags, pins, recents, revisions) is left
 * untouched.
 */
function applyFeatureVisibility(): void {
  const disabled = state.settings.disabledFeatures;
  for (const element of document.querySelectorAll<HTMLElement>("[data-feature]")) {
    const ids = String(element.dataset.feature ?? "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const visible = ids.every((id) => featureEnabled(id, disabled));
    element.classList.toggle("feature-off", !visible);
    if (!visible && element === document.activeElement) {
      element.blur?.();
    }
  }
  if (
    !featureOn("search") ||
    !featureOn("search.toolbar") ||
    !featureOn("search.results")
  ) {
    hideResults();
  }
  if (!featureOn("tags") || !featureOn("tags.filterBar")) {
    state.tagFilter = null;
  }
  if (!featureOn("treeFilter") || !featureOn("treeFilter.input")) {
    state.fileFilter = "";
    state.filterCollapsed.clear();
    if (els.treeFilter) els.treeFilter.value = "";
  }
  state.editor?.setSyntaxHighlighting?.(featureOn("syntaxHighlighting.editor"));
  if (!featureOn("autosave") || !featureOn("autosave.engine")) clearAutosave();
  updateStatusLeft();
  if (state.currentFile) {
    updateFileStats(state.editor?.getValue() ?? "", state.currentFile.size);
  } else {
    els.statusRight.textContent = "";
  }
  updateControls();
  renderTagFilter();
  renderTree();
  if (els.settingsDialog?.open) {
    const panels = settingsPanels();
    const active = panels.find(
      (panel) => panel.dataset.settingsPanel === state.settingsSection
    );
    if (active?.classList.contains("feature-off")) {
      const fallback = panels.find(
        (panel) => !panel.classList.contains("feature-off")
      );
      if (fallback) {
        activateSettingsSection(fallback.dataset.settingsPanel ?? "");
      }
    }
    updateSettingsPanelVisibility();
    applySettingsSearch();
  }
}

function errText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return "The operation could not be completed.";
}

/** Errors appear in a bottom-right toast, then clear. */
function setStatus(text: string | null | undefined): void {
  els.statusMessage.textContent = text ?? "";
  els.statusMessage.hidden = !text;
  if (els.toast) {
    els.toast.textContent = text ?? "";
    els.toast.hidden = !text;
  }
  clearTimeout(state.statusTimer ?? undefined);
  state.statusTimer = setTimeout(() => {
    els.statusMessage.hidden = true;
    if (els.toast) els.toast.hidden = true;
  }, 4000);
}

/**
 * Repository loading can take a moment on large folders, so a popup covers
 * the workspace while the backend scans. The browser only paints when the
 * main thread is idle, hence the yield before each backend call below.
 */
let repositoryLoadingShownAt = 0;
let repositoryLoadingTimer = 0;

function showRepositoryLoading(label: string, copy: string = ""): void {
  clearTimeout(repositoryLoadingTimer);
  repositoryLoadingTimer = 0;
  els.repoLoadingTitle.textContent = label;
  els.repoLoadingCopy.textContent = copy;
  els.repoLoadingCopy.hidden = !copy;
  els.repoLoading.hidden = false;
  document.body.classList.add("repository-loading");
  repositoryLoadingShownAt = performance.now();
}

/** Delay the overlay briefly so quick launches do not flash it. */
function scheduleRepositoryLoading(label: string, copy: string = ""): void {
  clearTimeout(repositoryLoadingTimer);
  repositoryLoadingTimer = setTimeout(() => showRepositoryLoading(label, copy), 150);
}

async function hideRepositoryLoading(): Promise<void> {
  clearTimeout(repositoryLoadingTimer);
  repositoryLoadingTimer = 0;
  if (els.repoLoading.hidden) return;
  // Keep the centered message on screen long enough to read, even when the
  // backend returns almost instantly.
  const elapsed = performance.now() - repositoryLoadingShownAt;
  if (elapsed < 700) {
    await new Promise((resolve) => setTimeout(resolve, 700 - elapsed));
  }
  els.repoLoading.hidden = true;
  document.body.classList.remove("repository-loading");
  repositoryLoadingShownAt = 0;
}

function nextFrame(): Promise<void> {
  return new Promise<void>((resolve) =>
    requestAnimationFrame(() => setTimeout(resolve, 0))
  );
}

/** Folders and files in the whole repository, shown on the Repository heading. */
function updateStatusLeft(): void {
  if (!featureOn("repositoryCounts") || !featureOn("repositoryCounts.statusCounts")) {
    els.statusLeft.textContent = "";
    if (els.repositoryLabel) els.repositoryLabel.title = "";
    return;
  }
  if (!state.repository) {
    els.statusLeft.textContent = "";
    if (els.repositoryLabel) els.repositoryLabel.title = "";
    return;
  }
  const folders = countFolders(state.tree);
  const files = countFiles(state.tree);
  const text = `${formatCount(folders)} folder${folders === 1 ? "" : "s"} · ${formatCount(files)} file${files === 1 ? "" : "s"}`;
  els.statusLeft.textContent = text;
  if (els.repositoryLabel) {
    els.repositoryLabel.title = `${state.repository.name}: ${text}`;
  }
}

/** Tree and header glyph families, keyed by lower-case extension. */
const FILE_KIND_BY_EXTENSION: Record<string, string> = {
  md: "markdown",
  markdown: "markdown",
  mdx: "markdown",
  txt: "text",
  text: "text",
  log: "text",
  js: "code",
  mjs: "code",
  cjs: "code",
  jsx: "code",
  ts: "code",
  tsx: "code",
  py: "code",
  rb: "code",
  go: "code",
  rs: "code",
  java: "code",
  kt: "code",
  kts: "code",
  c: "code",
  h: "code",
  cpp: "code",
  hpp: "code",
  cc: "code",
  cs: "code",
  php: "code",
  swift: "code",
  lua: "code",
  json: "json",
  jsonc: "json",
  json5: "json",
  css: "style",
  scss: "style",
  sass: "style",
  less: "style",
  styl: "style",
  html: "html",
  htm: "html",
  vue: "html",
  svelte: "html",
  xml: "xml",
  svg: "xml",
  yml: "config",
  yaml: "config",
  toml: "config",
  ini: "config",
  conf: "config",
  cfg: "config",
  env: "config",
  properties: "config",
  sh: "shell",
  bash: "shell",
  zsh: "shell",
  fish: "shell",
  ps1: "shell",
  bat: "shell",
  cmd: "shell",
  sql: "database",
  db: "database",
  sqlite: "database",
  csv: "table",
  tsv: "table",
  png: "image",
  jpg: "image",
  jpeg: "image",
  gif: "image",
  webp: "image",
  bmp: "image",
  ico: "image",
  avif: "image",
  pdf: "pdf",
  doc: "document",
  docx: "document",
  odt: "document",
  rtf: "document",
};

function fileKind(path: string): string {
  const name = basename(path).toLowerCase();
  const dot = name.lastIndexOf(".");
  const extension = dot > 0 ? name.slice(dot + 1) : "";
  return (
    FILE_KIND_BY_EXTENSION[extension] ??
    (extension || name.startsWith(".") ? "config" : "text")
  );
}

/** Point a glyph at the icon for this path, or clear it when no file is open. */
function setFileGlyph(element: HTMLElement | null, path: string | null): void {
  if (!element) return;
  if (path) element.dataset.kind = fileKind(path);
  else delete element.dataset.kind;
}

/** Words, characters, and size of the open file, shown in the filename tooltip. */
function updateFileStats(
  content: string,
  size: number | null | undefined
): void {
  if (!featureOn("editorStats") || !featureOn("editorStats.statusWords")) {
    els.statusRight.textContent = "";
    els.fileName.title = state.currentFile?.path ?? "";
    return;
  }
  const text = statsText(content, size);
  els.statusRight.textContent = text;
  els.fileName.title = text;
}

function countWords(text: string): number {
  // Same rule as the word count most editors use: runs of non-whitespace.
  let count = 0;
  const re = /\S+/g;
  while (re.exec(text)) count += 1;
  return count;
}

function formatCount(value: number): string {
  return value.toLocaleString();
}

function statsText(
  content: string,
  size: number | null | undefined
): string {
  const file = state.currentFile;
  if (!file) return "";
  const text = content ?? "";
  const words = countWords(text);
  const chars = text.replace(/\s/g, "").length;
  return [
    `${formatCount(words)} word${words === 1 ? "" : "s"}`,
    `${formatCount(chars)} char${chars === 1 ? "" : "s"}`,
    formatBytes(size ?? file.size ?? 0),
  ].join(" · ");
}

function setNotice(
  text: string | null | undefined,
  kind: string = "info"
): void {
  if (!text) {
    els.notice.hidden = true;
    els.noticeText.textContent = "";
    return;
  }
  els.noticeText.textContent = text;
  els.notice.className = kind === "info" ? "notice info" : "notice";
  els.notice.hidden = false;
}

/** Dismiss whatever message is showing without changing anything else. */
function dismissNotice(): boolean {
  if (els.notice.hidden) return false;
  setNotice("");
  return true;
}

function updateTitle(): void {
  if (state.currentFile) {
    const marker = state.dirty ? "• " : "";
    document.title = `${state.currentFile.name} — Plainfold`;
  } else {
    document.title = "Plainfold";
  }
}

function fontValue(raw: string | null | undefined): string {
  const value = (raw ?? "").trim() || "Consolas";
  if (value.includes(",") || value.startsWith('"') || value.startsWith("'")) {
    return value;
  }
  return `"${value.replaceAll('"', "")}"`;
}

/** Every theme the settings list offers. Only `system` follows the OS. */
const THEMES = new Set<string>([
  "light",
  "white",
  "dark",
  "sepia",
  "nord",
  "solarized-light",
  "solarized-dark",
  "midnight",
  "forest",
]);

const DARK_THEMES = new Set<string>([
  "dark",
  "nord",
  "solarized-dark",
  "midnight",
  "forest",
]);

const ACCENTS = new Set<string>([
  "theme",
  "blue",
  "teal",
  "green",
  "amber",
  "orange",
  "rose",
  "violet",
  "slate",
]);

function themeName(): string {
  const setting = state.settings.theme ?? "system";
  if (setting === "system") return media.matches ? "dark" : "light";
  return THEMES.has(setting) ? setting : media.matches ? "dark" : "light";
}

function accentName(): string {
  const setting = state.settings.accent ?? "theme";
  return ACCENTS.has(setting) ? setting : "theme";
}

function normalizeAccentAreas(value: unknown): string[] {
  const selected = new Set(
    Array.isArray(value) ? value : DEFAULT_SETTINGS.accentAreas
  );
  return ACCENT_AREAS.filter((area) => selected.has(area));
}

function contentBackgroundName(): string {
  const setting = state.settings.contentBackground ?? "theme";
  return CONTENT_BACKGROUNDS.has(setting) ? setting : "theme";
}

function contentBackgroundIsDark(): boolean {
  const background = contentBackgroundName();
  if (background === "theme") return DARK_THEMES.has(themeName());
  return background === "dark" || background === "black";
}

function editorThemeName(): string {
  if (contentBackgroundName() === "theme") return state.theme;
  return contentBackgroundIsDark() ? "dark" : "content-light";
}

function applyTheme(): void {
  const theme = themeName();
  const contentDark = contentBackgroundIsDark();
  const areas = new Set(normalizeAccentAreas(state.settings.accentAreas));
  state.theme = theme;
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.mode = DARK_THEMES.has(theme) ? "dark" : "light";
  document.documentElement.dataset.accent = accentName();
  document.documentElement.dataset.content = contentBackgroundName();
  document.documentElement.dataset.contentMode = contentDark ? "dark" : "light";
  for (const area of ACCENT_AREAS) {
    document.documentElement.dataset[ACCENT_AREA_ATTRIBUTES[area]] = areas.has(area)
      ? "on"
      : "off";
  }
  document.documentElement.style.setProperty(
    "--editor-font",
    `${fontValue(state.settings.fontFamily)}, "DejaVu Sans Mono", monospace`
  );
  applyLayout();
  applyEditorSize();
  state.editor?.setTheme(editorThemeName());
}

/** Desktop chrome can be dialed back to the menu-first layout. */
function applyLayout(): void {
  const menuTitlebar = state.settings.layoutMenuTitlebar !== false;
  const statusbar = Boolean(state.settings.layoutStatusbar);
  const fileActions = Boolean(state.settings.layoutFileActions);
  document.documentElement.dataset.menuTitlebar = menuTitlebar ? "on" : "off";
  document.documentElement.dataset.statusbar = statusbar ? "on" : "off";
  document.documentElement.dataset.fileActions = fileActions ? "on" : "off";
  if (!menuTitlebar) closeMenus();
}

function clampZoom(value: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value)));
}

/** The size the editor uses, from the font size in Settings. */
function editorFontSize(): number {
  return clampZoom(Number(state.settings.fontSize) || 14);
}

/** Ctrl+wheel is the webview's own window zoom, so nothing here reacts to
 *  the wheel; this only keeps the editor text at the Settings size. */
function applyEditorSize(): void {
  document.documentElement.style.setProperty(
    "--editor-size",
    `${editorFontSize()}px`
  );
}

/**
 * Editor zoom is its own axis: it only changes the text size in the editor
 * pane, so the window chrome keeps whatever UI zoom the webview has.
 */
function setEditorZoom(nextSize: number): void {
  const size = clampZoom(nextSize);
  if (size === editorFontSize()) return;
  state.settings.fontSize = size;
  applyEditorSize();
  if (els.settingFontSize) els.settingFontSize.value = String(size);
  state.settingsDirty = true;
  state.settingsRevision += 1;
  clearTimeout(state.editorZoomTimer ?? undefined);
  state.editorZoomTimer = setTimeout(() => {
    state.editorZoomTimer = null;
    saveSettingsNow();
  }, 350);
}

function handleEditorWheel(event: WheelEvent): void {
  if (!(event.ctrlKey || event.metaKey)) return;
  if (
    !state.currentFile ||
    !(event.target instanceof Node) ||
    !els.editor?.contains(event.target)
  )
    return;
  event.preventDefault();
  event.stopPropagation();
  setEditorZoom(editorFontSize() + (event.deltaY < 0 ? 1 : -1));
}

function applySettings(next: Settings | Partial<Settings>): void {
  state.settings = { ...DEFAULT_SETTINGS, ...next };
  state.settings.disabledFeatures = Array.isArray(state.settings.disabledFeatures)
    ? [...state.settings.disabledFeatures]
    : [];
  state.settings.recentRepositories = Array.isArray(state.settings.recentRepositories)
    ? [...state.settings.recentRepositories]
    : [];
  state.settings.accentAreas = normalizeAccentAreas(state.settings.accentAreas);
  Object.assign(state.settings, normalizeColorSettings(state.settings));
  state.recentRepositoryEntries = reconcileRepositoryEntries(
    state.recentRepositoryEntries,
    state.settings.recentRepositories
  );
  state.settingsDraftFeatures = new Set(state.settings.disabledFeatures);
  applyTheme();
  state.editor?.setTabWidth(state.settings.tabWidth);
  clearAutosave();
  scheduleAutosave();
  applyFeatureVisibility();
  applySectionColors();
  renderShortLists();
  renderTree();
  renderRepositorySkeletons();
  refreshSettingsDynamic();
  syncFeatureSwitches();
}

function readWrapSetting(): boolean {
  try {
    return localStorage.getItem(WRAP_STORAGE_KEY) !== "0";
  } catch {
    return true;
  }
}

function writeWrapSetting(enabled: boolean): void {
  try {
    localStorage.setItem(WRAP_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    return;
  }
}

function loadSidebarWidth(): number {
  try {
    const value = Number(localStorage.getItem(SIDEBAR_STORAGE_KEY));
    if (Number.isFinite(value) && value >= SIDEBAR_MIN && value <= SIDEBAR_MAX) {
      return value;
    }
  } catch {
    return SIDEBAR_DEFAULT;
  }
  return SIDEBAR_DEFAULT;
}

function applySidebarWidth(width: number): number {
  const next = Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(width)));
  state.sidebarWidth = next;
  els.layout.style.setProperty("--sidebar-width", `${next}px`);
  els.paneResizer.setAttribute("aria-valuenow", String(next));
  return next;
}

function saveSidebarWidth(): void {
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, String(state.sidebarWidth));
  } catch {
    return;
  }
}

function applySidebarCollapsed(collapsed: boolean): void {
  state.sidebarCollapsed = Boolean(collapsed);
  document.documentElement.dataset.sidebarCollapsed = state.sidebarCollapsed ? "on" : "off";
  els.sidebarToggle?.setAttribute("aria-pressed", String(state.sidebarCollapsed));
  els.sidebarToggle?.setAttribute(
    "title",
    state.sidebarCollapsed ? "Show sidebar" : "Hide sidebar"
  );
  try {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, state.sidebarCollapsed ? "1" : "0");
  } catch {
    return;
  }
}

function updateControls(): void {
  const hasRepository = Boolean(state.repository);
  const hasFile = Boolean(state.currentFile);
  els.search.disabled =
    !hasRepository || !featureOn("search") || !featureOn("search.toolbar");
  els.treeFilter.disabled =
    !hasRepository || !featureOn("treeFilter") || !featureOn("treeFilter.input");
  els.sortAlpha.disabled =
    !hasRepository || !featureOn("sortAndOrder") || !featureOn("sortAndOrder.sortButton");
  els.newFile.disabled =
    !hasRepository || !featureOn("createDelete") || !featureOn("createDelete.newFile");
  els.newFolder.disabled =
    !hasRepository || !featureOn("createDelete") || !featureOn("createDelete.newFolder");
  const wrapAvailable = hasFile && featureOn("wrap") && featureOn("wrap.toggle");
  els.wrapToggle.disabled = !wrapAvailable;
  els.saveButton.disabled = !hasFile || state.currentFile?.readOnly || !state.dirty;
  els.saveButton.title = state.currentFile?.readOnly ? "This file is read-only" : "Save (Ctrl+S)";
  els.closeFile.hidden = !hasFile;
  els.fileNameClose.hidden = !hasFile;
  if (els.menuSave) {
    els.menuSave.disabled = !hasFile || state.currentFile?.readOnly || !state.dirty;
    els.menuSave.title = state.currentFile?.readOnly
      ? "This file is read-only"
      : !hasFile
        ? "No file is open"
        : "Save the open file (Ctrl+S)";
  }
  if (els.menuCloseFile) els.menuCloseFile.disabled = !hasFile;
  if (els.menuWrap) {
    els.menuWrap.disabled = !wrapAvailable;
    els.menuWrap.setAttribute("aria-checked", String(Boolean(state.wrap)));
  }
  refreshMenuState();
  if (els.maintenanceRescan) {
    els.maintenanceRescan.disabled = !hasRepository;
  }
  if (els.searchRescan) {
    els.searchRescan.disabled = !hasRepository;
  }
  if (els.maintenanceClearRecents) {
    els.maintenanceClearRecents.disabled =
      !featureOn("recentRepositories") ||
      !featureOn("recentRepositories.removeAction");
  }
  const filtered = Boolean(state.tagFilter || state.fileFilter);
  els.tree.classList.toggle("filtered", filtered);
  placeSearchField(hasFile);
  if (!hasRepository) {
    els.emptyState.hidden = false;
    els.editorPane.hidden = true;
    els.emptyTitle.textContent = "Welcome";
    els.emptyCopy.textContent =
      "No files yet. Files in your repository appear here.";
    setEmptyAction("Open repository", false, "");
  } else if (!hasFile) {
    els.emptyState.hidden = false;
    els.editorPane.hidden = true;
    els.emptyTitle.textContent = "Files";
    els.emptyCopy.textContent =
      homeEmptyCopy();
    const canCreateEmpty = featureOn("createDelete") && featureOn("createDelete.emptyNewFile");
    setEmptyAction("New file", !canCreateEmpty, canCreateEmpty
      ? "Create a file in the selected folder"
      : "New file is turned off. It can be restored under Settings > Features.");
  } else {
    els.emptyState.hidden = true;
    els.emptyOpen.disabled = false;
    els.emptyOpen.title = "";
  }
  syncHomeFilterControls();
}

function homeEmptyCopy(): string {
  if (state.homeFilter === "pinned") {
    return "No pinned files yet. Pin a file to see it here.";
  }
  if (state.homeFilter === "recent") {
    return "No recent files yet. Files you open will appear here.";
  }
  return "Choose a file from the sidebar to begin editing.";
}

function placeSearchField(editing: boolean): void {
  const field = els.search?.closest(".sidebar-search");
  const target = editing ? els.sidebarSearchSlot : els.contentSearchSlot;
  if (!field || !target || field.parentElement === target) return;
  target.append(field);
}

function setEmptyAction(label: string, disabled: boolean, title: string): void {
  els.emptyOpen.disabled = disabled;
  els.emptyOpen.title = title;
  // The button's label span is fixed markup in index.html.
  els.emptyOpen.querySelector("span")!.textContent = label;
  if (els.emptySecondary) {
    els.emptySecondary.textContent = label;
    els.emptySecondary.disabled = disabled;
    els.emptySecondary.title = title;
  }
}

function syncHomeFilterControls(): void {
  for (const control of document.querySelectorAll<HTMLElement>(
    "[data-home-filter]"
  )) {
    const active = control.dataset.homeFilter === state.homeFilter;
    control.classList.toggle("is-active", active);
    if (control.classList.contains("content-tab")) {
      control.setAttribute("aria-selected", String(active));
      control.removeAttribute("aria-pressed");
    } else {
      control.setAttribute("aria-pressed", String(active));
      control.removeAttribute("aria-selected");
    }
  }
}

function setHomeFilter(filter: string): void {
  if (!["all", "pinned", "recent"].includes(filter)) return;
  state.homeFilter = filter;
  if (state.repository) {
    renderTree();
    updateControls();
  } else {
    syncHomeFilterControls();
  }
}

function handleNotices(notices: string[] | null | undefined): void {
  if (!notices?.length) return;
  setStatus(notices.join(" "));
  if (state.currentFile) setNotice(notices.join(" "), "info");
}

/* ------------------------------------------------------------------ */
/* Repository and tree                                                 */
/* ------------------------------------------------------------------ */

async function chooseRepository(): Promise<void> {
  try {
    if (!(await resolvePendingChanges())) return;
  } catch (error) {
    setStatus(errText(error));
    setNotice(errText(error), "warn");
    return;
  }
  let selected: string | null;
  try {
    selected = await openDialog({
      directory: true,
      multiple: false,
      title: "Open a repository folder",
    });
  } catch (error) {
    setStatus(errText(error));
    setNotice(errText(error), "warn");
    return;
  }
  if (!selected) return;
  // The unsaved-changes question was already answered before the folder
  // picker, so do not ask a second time.
  await activateRepository(selected, { checkPending: false });
}

async function activateRepository(
  path: string,
  { checkPending = true }: { checkPending?: boolean } = {}
): Promise<boolean> {
  try {
    // Never let a repository change overtake an in-flight settings save.
    if (!(await flushSettingsSave())) {
      setStatus("Settings could not be saved, so the repository was not changed.");
      return false;
    }
  } catch (error) {
    setStatus(errText(error));
    setNotice(errText(error), "warn");
    return false;
  }
  if (checkPending) {
    try {
      // Switching repositories discards the open editor, so use the same
      // unsaved-changes question as opening a file or closing the app.
      if (!(await resolvePendingChanges())) return false;
    } catch (error) {
      setStatus(errText(error));
      setNotice(errText(error), "warn");
      return false;
    }
  }
  try {
    setStatus("Loading repository…");
    showRepositoryLoading("Loading repository", `Reading ${repositoryName(path)}…`);
    await nextFrame();
    const snapshot = await api.openRepository(path);
    applySnapshot(snapshot);
    await refreshOrganization();
    handleNotices(snapshot.notices);
    setStatus(state.repository ? `Opened ${state.repository.name}.` : "Ready");
    return true;
  } catch (error) {
    setStatus(errText(error));
    setNotice(errText(error), "warn");
    return false;
  } finally {
    await hideRepositoryLoading();
  }
}

/** Last path segment of a folder, for the loading popup title. */
function repositoryName(path: string): string {
  const parts = String(path ?? "").split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 1] ?? String(path ?? "");
}

function applySnapshot(snapshot: Snapshot): void {
  closeEditor({ silent: true });
  els.search.value = "";
  els.treeFilter.value = "";
  hideResults();
  state.settings = { ...DEFAULT_SETTINGS, ...snapshot.settings };
  // Snapshot-level repository data is server-managed and may be present even
  // when an older backend omits it from settings. Keep the rich entries for
  // rendering, but mirror only their paths into settings for persistence.
  state.settings.disabledFeatures = Array.isArray(state.settings.disabledFeatures)
    ? [...state.settings.disabledFeatures]
    : [];
  state.settings.recentRepositories = Array.isArray(state.settings.recentRepositories)
    ? [...state.settings.recentRepositories]
    : [];
  if (Array.isArray(snapshot.recentRepositories)) {
    state.recentRepositoryEntries = normalizeRepositoryEntries(
      snapshot.recentRepositories
    );
    state.settings.recentRepositories = state.recentRepositoryEntries.map(
      (entry) => entry.path
    );
  } else {
    state.recentRepositoryEntries = reconcileRepositoryEntries(
      state.recentRepositoryEntries,
      state.settings.recentRepositories
    );
  }
  // Older backends include the last-opened repository outside `settings`.
  const legacySnapshot = snapshot as Snapshot & {
    lastRepository?: string | null;
  };
  if (legacySnapshot.lastRepository !== undefined) {
    state.settings.lastRepository = legacySnapshot.lastRepository;
  }
  state.savedSettings = { ...state.settings };
  Object.assign(state.settings, normalizeColorSettings(state.settings));
  state.settingsDraftFeatures = new Set(state.settings.disabledFeatures);
  state.searchIndexMessage = "";
  state.version = snapshot.version ?? "";
  els.appVersion.textContent = snapshot.version ? `v${snapshot.version}` : "";
  if (els.settingsAboutVersion) {
    els.settingsAboutVersion.textContent = snapshot.version
      ? `Plainfold v${snapshot.version}`
      : "Plainfold";
  }
  state.repository = snapshot.repository;
  state.tree = snapshot.tree ?? [];
  state.expanded = new Set();
  state.filterCollapsed = new Set();
  state.selected = null;
  state.tagFilter = null;
  state.fileFilter = "";
  state.homeFilter = "all";
  state.tags = new Map();
  state.tagCounts = [];
  state.pins = [];
  state.recents = [];
  state.undoInfo = { undoLabel: null, redoLabel: null };
  refreshUndoState();
  applyTheme();
  els.repositoryLabel.textContent = state.repository ? state.repository.name : "Repository";
  const repositoryPath = state.repository ? state.repository.path : "";
  els.repositoryLabel.title = repositoryPath;
  els.repositoryLabel.style.cursor = repositoryPath ? "help" : "";
  applyFeatureVisibility();
  renderTree();
  renderShortLists();
  renderRepositorySkeletons();
  renderTagFilter();
  refreshSettingsDynamic();
  syncSettingsFields();
  applySectionColors();
  updateControls();
  updateStatusLeft();
  updateTitle();
}

async function loadTree(): Promise<void> {
  if (!state.repository) {
    state.tree = [];
    renderTree();
    return;
  }
  try {
    state.tree = await api.listTree();
    if (state.selected && !findNode(state.tree, state.selected)) {
      state.selected = null;
    }
    renderTree();
    updateStatusLeft();
    updateControls();
  } catch (error) {
    setStatus(errText(error));
  }
  refreshUndoState();
}

async function refreshOrganization(): Promise<void> {
  if (!state.repository) {
    state.tags = new Map();
    state.tagCounts = [];
    state.pins = [];
    state.recents = [];
    renderShortLists();
    renderTagFilter();
    renderFileTags();
    return;
  }
  try {
    const organization = await api.getOrganization();
    const tags = new Map();
    for (const [path, list] of Object.entries(organization.tags ?? {})) {
      tags.set(path, list);
    }
    state.tags = tags;
    state.tagCounts = organization.tagCounts ?? [];
    state.pins = organization.pins ?? [];
    state.recents = organization.recents ?? [];
    renderShortLists();
    renderTagFilter();
    renderFileTags();
    renderTree();
    updateControls();
  } catch (error) {
    setStatus(errText(error));
  }
}

function renderShortLists(): void {
  const pinnedLimit = state.settings.pinnedLimit ?? 5;
  const recentLimit = state.settings.recentLimit ?? 5;
  els.pinnedTitle.title = `Pinned (showing up to ${pinnedLimit}) — click to change how many are shown`;
  els.recentTitle.title = `Recent (showing up to ${recentLimit}) — click to change how many are shown`;
  renderShortList(els.pinnedList, state.pins.slice(0, pinnedLimit), "Nothing pinned.", "pinned");
  renderShortList(
    els.recentList,
    state.recents.slice(0, recentLimit),
    "No recent files.",
    "recent"
  );
}

/* ------------------------------------------------------------------ */
/* Saved repositories                                                 */
/* ------------------------------------------------------------------ */

function recentRepositoryLimit(): number {
  return Math.min(
    20,
    Math.max(1, Math.round(Number(state.settings.recentRepositoryLimit) || 8))
  );
}

/** Rich entries ({ path, name, exists }) capped by the display limit. */
function savedRepositoryEntries(): RepositoryEntry[] {
  return limitRepositoryEntries(
    state.recentRepositoryEntries,
    recentRepositoryLimit()
  );
}

/**
 * Wire the saved-repositories service. The service never imports main.js;
 * every bit of state and every action is supplied as a callback here.
 */
function configureRepositoryService(): void {
  configureRepositories({
    getState: () => state,
    getEntries: () => state.recentRepositoryEntries,
    getSavedEntries: savedRepositoryEntries,
    setEntries: (entries, { removedPath } = {}) => {
      state.recentRepositoryEntries = normalizeRepositoryEntries(entries);
      // Settings persistence keeps a plain path list; rendering uses the rich
      // entries above.
      state.settings.recentRepositories = state.recentRepositoryEntries.map(
        (entry) => entry.path
      );
      // Mirror the backend: only move the last-opened pointer when the entry
      // it pointed at was the one removed.
      state.settings.lastRepository = repositoryLastAfterRemoval(
        state.recentRepositoryEntries,
        state.settings.lastRepository,
        removedPath
      );
      state.savedSettings = {
        ...state.savedSettings,
        recentRepositories: [...state.settings.recentRepositories],
        lastRepository: state.settings.lastRepository,
      };
    },
    getLimit: recentRepositoryLimit,
    isFeatureOn: featureOn,
    activateRepository,
    removeRecentRepository: async (path) => {
      // Settings and saved-repository writes share settings.json. Flush the
      // settings chain first so the removal cannot be overwritten by an older
      // settings snapshot.
      if (!(await flushSettingsSave())) {
        throw new Error(
          "Settings could not be saved, so the saved repository was not removed."
        );
      }
      return api.removeRecentRepository(path);
    },
    setStatus,
    decorateRepository: (button, name, entry) =>
      decorateRepository(button, name, entry.path),
    onRepositoryContextMenu: (event, entry) =>
      openColorContextMenu(event, {
        repositoryPath: entry.path,
        repositoryName: entry.name,
      }),
    elements: {
      sidebar: els.repositoryList,
      welcome: els.welcomeRepositories,
      settings: els.settingsRepositoriesList,
    },
  });
}

/** Sidebar and welcome-screen repositories. */
function renderRepositorySkeletons(): void {
  repositories.renderSidebar();
  repositories.renderWelcome();
}

function renderSettingsRepositories(): void {
  repositories.renderSettingsList();
}

function renderShortList(
  element: HTMLElement,
  paths: string[],
  emptyText: string,
  source: string
): void {
  element.textContent = "";
  if (!paths.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = emptyText;
    element.append(li);
    return;
  }
  const existing = new Set(flattenTree(state.tree).map((node) => node.path));
  for (const path of paths) {
    if (!existing.has(path)) continue;
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = basename(path);
    button.title = path;
    decorateLabel(button, path);
    button.addEventListener("click", () => openFile(path));
    button.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      const node = findNode(state.tree, path);
      if (!node) return;
      state.selected = path;
      renderTree();
      showContextMenu(event.clientX, event.clientY, node, source);
    });
    li.append(button);
    element.append(li);
  }
  if (!element.children.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = emptyText;
    element.append(li);
  }
}

function renderTagFilter(): void {
  els.tagFilter.textContent = "";
  if (!state.tagCounts.length) {
    state.tagFilter = null;
    return;
  }
  const activeTag = state.tagFilter;
  if (
    activeTag &&
    !state.tagCounts.some(
      (item) => item.tag.toLowerCase() === activeTag.toLowerCase()
    )
  ) {
    state.tagFilter = null;
  }
  for (const { tag, count } of state.tagCounts) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tag-chip";
    if (state.tagFilter && state.tagFilter.toLowerCase() === tag.toLowerCase()) {
      button.classList.add("active");
    }
    button.title = `Filter by ${tag}`;
    const label = document.createElement("span");
    label.textContent = tag;
    const countEl = document.createElement("span");
    countEl.className = "tag-count";
    countEl.textContent = String(count);
    button.append(label, countEl);
    button.addEventListener("click", () => {
      if (state.tagFilter && state.tagFilter.toLowerCase() === tag.toLowerCase()) {
        state.tagFilter = null;
      } else {
        state.tagFilter = tag;
      }
      state.filterCollapsed.clear();
      renderTagFilter();
      renderTree();
      updateControls();
    });
    els.tagFilter.append(button);
  }
}

function treeForDisplay(): TreeNode[] {
  let display = state.tree;
  if (state.homeFilter === "pinned" || state.homeFilter === "recent") {
    const paths = state.homeFilter === "pinned" ? state.pins : state.recents;
    display = filterTree(display, new Set(paths));
  }
  if (state.tagFilter) {
    const needle = state.tagFilter.toLowerCase();
    const matching = new Set<string>();
    for (const [path, tags] of state.tags) {
      if (tags.some((tag) => tag.toLowerCase() === needle)) matching.add(path);
    }
    display = filterTree(display, matching);
  }
  if (state.fileFilter) {
    display = filterTreeByQuery(display, state.fileFilter);
  }
  return display;
}

function renderTree(): void {
  const activeElement = document.activeElement;
  const activeEntry =
    activeElement instanceof HTMLElement && els.tree.contains(activeElement)
      ? activeElement.closest<HTMLElement>(".tree-entry")
      : null;
  if (activeEntry?.dataset.path) {
    state.pendingTreeFocus = activeEntry.dataset.path;
  }
  els.tree.textContent = "";
  if (!state.repository) {
    els.treeEmpty.hidden = true;
    return;
  }
  const display = treeForDisplay();
  const all = flattenTree(display);
  els.treeEmpty.hidden = all.length > 0;
  els.treeEmpty.textContent = state.tagFilter
    ? "No files carry this tag."
    : state.fileFilter
      ? "No items match this filter."
      : state.homeFilter === "pinned"
        ? "No pinned files yet."
        : state.homeFilter === "recent"
          ? "No recent files yet."
          : "This repository is empty.";
  const filtered = Boolean(state.tagFilter || state.fileFilter);
  renderNodes(display, 0, filtered);
  const entries = [...els.tree.querySelectorAll<HTMLElement>(".tree-entry")];
  entries.forEach((entry) => {
    entry.tabIndex = -1;
  });
  const focusTarget =
    entries.find((entry) => entry.dataset.path === state.focusPath) ||
    entries.find((entry) => entry.dataset.path === state.selected) ||
    entries[0];
  if (focusTarget) focusTarget.tabIndex = 0;
  if (state.pendingTreeFocus) {
    const pending = entries.find(
      (entry) => entry.dataset.path === state.pendingTreeFocus
    );
    state.pendingTreeFocus = null;
    pending?.focus();
  }
}

function selectTreePath(path: string): void {
  state.selected = path;
  for (const row of els.tree.querySelectorAll<HTMLElement>(".tree-row")) {
    row.classList.toggle("selected", row.dataset.path === path);
  }
  for (const entry of els.tree.querySelectorAll<HTMLElement>(".tree-entry")) {
    entry.setAttribute(
      "aria-selected",
      entry.dataset.path === path ? "true" : "false"
    );
  }
}

function treeEntryList(): HTMLElement[] {
  return [...els.tree.querySelectorAll<HTMLElement>(".tree-entry")];
}

function treeNodeExpanded(path: string, filtered: boolean): boolean {
  if (!filtered) return state.expanded.has(path);
  return !state.filterCollapsed.has(path);
}

function setTreeNodeExpanded(
  path: string,
  expanded: boolean,
  filtered: boolean
): void {
  if (!filtered) {
    if (expanded) state.expanded.add(path);
    else state.expanded.delete(path);
    return;
  }
  if (expanded) state.filterCollapsed.delete(path);
  else state.filterCollapsed.add(path);
}

function handleTreeKeydown(event: KeyboardEvent): void {
  if (!(event.target instanceof Element)) return;
  const entry = event.target.closest<HTMLElement>(".tree-entry");
  if (!entry) return;
  const entries = treeEntryList();
  const index = entries.indexOf(entry);
  if (index < 0) return;
  // Every rendered tree entry carries data-path.
  const node = findNode(state.tree, entry.dataset.path!);
  const filtered = Boolean(state.tagFilter || state.fileFilter);
  const focusAt = (nextIndex: number): void => {
    const next = entries[nextIndex];
    if (!next) return;
    entries.forEach((item) => {
      item.tabIndex = -1;
    });
    next.tabIndex = 0;
    next.focus();
  };

  switch (event.key) {
    case "ArrowDown":
      event.preventDefault();
      focusAt(Math.min(entries.length - 1, index + 1));
      break;
    case "ArrowUp":
      event.preventDefault();
      focusAt(Math.max(0, index - 1));
      break;
    case "Home":
      event.preventDefault();
      focusAt(0);
      break;
    case "End":
      event.preventDefault();
      focusAt(entries.length - 1);
      break;
    case "ArrowRight":
      if (node?.isDir) {
        event.preventDefault();
        if (!treeNodeExpanded(node.path, filtered)) {
          setTreeNodeExpanded(node.path, true, filtered);
          state.pendingTreeFocus = node.path;
          renderTree();
        } else if (entries[index + 1]?.dataset.parent === node.path) {
          focusAt(index + 1);
        }
      }
      break;
    case "ArrowLeft":
      event.preventDefault();
      if (node?.isDir && treeNodeExpanded(node.path, filtered)) {
        setTreeNodeExpanded(node.path, false, filtered);
        state.pendingTreeFocus = node.path;
        renderTree();
      } else {
        const parentPath = parentOf(entry.dataset.path!);
        if (parentPath) {
          focusAt(entries.findIndex((item) => item.dataset.path === parentPath));
        }
      }
      break;
    case "Enter":
    case " ":
      event.preventDefault();
      entry.click();
      break;
    default:
      break;
  }
}

function renderNodes(
  nodes: TreeNode[],
  depth: number,
  filtered: boolean
): void {
  const canDragReorder = featureOn("sortAndOrder.dragReorder");
  const canDragMove = featureOn("sortAndOrder.dragMove");
  const canDrag = canDragReorder || canDragMove;
  for (const node of nodes) {
    const row = document.createElement("div");
    row.className = "tree-row";
    row.setAttribute("role", "none");
    row.dataset.path = node.path;
    row.dataset.parent = parentOf(node.path);
    row.dataset.isDir = node.isDir ? "true" : "false";
    row.dataset.name = node.name;
    row.style.paddingLeft = `${depth * 14}px`;
    if (state.selected === node.path) row.classList.add("selected");
    row.draggable = !filtered && canDrag;

    const disclosure = document.createElement("span");
    disclosure.className = "tree-disclosure";
    disclosure.setAttribute("aria-hidden", "true");
    const expanded = treeNodeExpanded(node.path, filtered);
    if (node.isDir) {
      disclosure.classList.add(expanded ? "expanded" : "collapsed");
      disclosure.addEventListener("click", (event) => {
        event.stopPropagation();
        setTreeNodeExpanded(node.path, !expanded, filtered);
        state.pendingTreeFocus = node.path;
        renderTree();
      });
    } else {
      disclosure.classList.add("leaf");
    }

    const entry = document.createElement("button");
    entry.type = "button";
    entry.className = "tree-entry";
    entry.title = node.path;
    entry.dataset.path = node.path;
    entry.setAttribute("role", "treeitem");
    entry.setAttribute("aria-level", String(depth + 1));
    entry.setAttribute(
      "aria-selected",
      state.selected === node.path ? "true" : "false"
    );
    if (node.isDir) {
      entry.setAttribute("aria-expanded", expanded ? "true" : "false");
    }
    const glyph = document.createElement("span");
    glyph.className = node.isDir ? "folder-glyph" : "file-glyph";
    glyph.setAttribute("aria-hidden", "true");
    if (!node.isDir) setFileGlyph(glyph, node.path);
    const name = document.createElement("span");
    name.className = "tree-name";
    name.textContent = node.name;
    entry.append(glyph, name);
    decorateTreeEntry(glyph, name, node.path, node.isDir);
    if (node.isSymlink) {
      const kind = document.createElement("span");
      kind.className = "tree-kind";
      kind.textContent = "link";
      entry.append(kind);
    }
    entry.addEventListener("click", () => {
      state.selected = node.path;
      if (node.isDir) {
        setTreeNodeExpanded(node.path, !expanded, filtered);
        state.pendingTreeFocus = node.path;
        renderTree();
      } else {
        openFile(node.path);
      }
    });
    entry.addEventListener("focus", () => {
      state.focusPath = node.path;
      selectTreePath(node.path);
    });
    row.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      state.selected = node.path;
      renderTree();
      showContextMenu(event.clientX, event.clientY, node);
    });
    row.addEventListener("dragstart", (event) => {
      if (filtered || state.saving || state.moving || !canDrag) {
        event.preventDefault();
        return;
      }
      state.dragSource = {
        path: node.path,
        parent: parentOf(node.path),
        name: node.name,
      };
      els.rootDropZone.hidden = !state.dragSource.parent || !canDragMove;
      // A drag always carries a DataTransfer.
      event.dataTransfer!.effectAllowed = "move";
      event.dataTransfer!.setData("text/plain", node.path);
      row.classList.add("dragging");
    });
    const clearDrop = (): void => {
      row.classList.remove("drop-target", "drop-into");
      delete row.dataset.dropMode;
      els.tree.querySelectorAll(".drop-target, .drop-into").forEach((element) => {
        element.classList.remove("drop-target", "drop-into");
      });
      els.tree.classList.remove("drop-root");
      els.rootDropZone.classList.remove("drop-root");
      els.rootDropZone.hidden = true;
    };
    row.addEventListener("dragend", () => {
      state.dragSource = null;
      row.classList.remove("dragging");
      clearDrop();
    });
    row.addEventListener("dragover", (event) => {
      const source = state.dragSource;
      if (!source || source.path === node.path) return;
      const sameParent = source.parent === parentOf(node.path);
      const canReorderHere = sameParent && canDragReorder;
      const canMoveInto =
        canDragMove &&
        node.isDir &&
        node.path !== source.parent &&
        !isPathWithin(node.path, source.path);
      if (!canReorderHere && !canMoveInto) return;
      event.preventDefault();
      event.dataTransfer!.dropEffect = "move";
      const rect = row.getBoundingClientRect();
      const ratio = (event.clientY - rect.top) / Math.max(rect.height, 1);
      const into =
        canMoveInto &&
        (!sameParent || !canDragReorder || (ratio > 0.25 && ratio < 0.75));
      row.classList.toggle("drop-target", !into);
      row.classList.toggle("drop-into", into);
      row.dataset.dropMode =
        into && canMoveInto ? "into" : canReorderHere ? "reorder" : "";
    });
    row.addEventListener("dragleave", () => {
      row.classList.remove("drop-target", "drop-into");
    });
    row.addEventListener("drop", async (event) => {
      event.preventDefault();
      const source = state.dragSource;
      const mode = row.dataset.dropMode;
      clearDrop();
      if (!source) return;
      if (mode === "into") {
        if (canDragMove) await movePath(source.path, node.path);
      } else if (mode === "reorder" && canDragReorder) {
        await dropReorder(node, event);
      }
    });

    row.append(disclosure, entry);
    els.tree.append(row);

    if (node.isDir && expanded && node.children?.length) {
      renderNodes(node.children, depth + 1, filtered);
    }
  }
}

async function dropReorder(
  targetNode: TreeNode,
  event: DragEvent
): Promise<void> {
  const source = state.dragSource;
  if (!source) return;
  if (!featureOn("sortAndOrder") || !featureOn("sortAndOrder.dragReorder")) return;
  const parent = parentOf(targetNode.path);
  if (source.parent !== parent) return;

  const siblingRows = [
    ...els.tree.querySelectorAll<HTMLElement>(".tree-row"),
  ].filter((row) => row.dataset.parent === parent);
  // Rendered tree rows always set data-name.
  const names = siblingRows.map((row) => row.dataset.name!);
  const sourceIndex = names.indexOf(source.name);
  if (sourceIndex === -1) return;
  names.splice(sourceIndex, 1);
  let targetIndex = names.indexOf(targetNode.name);
  if (targetIndex === -1) return;
  const row = event.currentTarget;
  if (!(row instanceof HTMLElement)) return;
  const rect = row.getBoundingClientRect();
  if (event.clientY > rect.top + rect.height / 2) targetIndex += 1;
  names.splice(targetIndex, 0, source.name);

  try {
    await api.setSortOrder(parent, names);
    await loadTree();
    setStatus("Custom order saved.");
  } catch (error) {
    setStatus(errText(error));
  }
}

function ensureExpanded(path: string): void {
  let parent = parentOf(path);
  while (parent) {
    state.expanded.add(parent);
    parent = parentOf(parent);
  }
}

function siblingNodes(node: TreeNode): TreeNode[] {
  const parent = parentOf(node.path);
  if (!parent) return state.tree;
  return findNode(state.tree, parent)?.children ?? [];
}

async function moveNode(node: TreeNode, delta: number): Promise<void> {
  if (!featureOn("sortAndOrder") || !featureOn("sortAndOrder.dragReorder")) return;
  const parent = parentOf(node.path);
  const siblings = siblingNodes(node);
  const names = siblings.map((sibling) => sibling.name);
  const index = siblings.findIndex((sibling) => sibling.path === node.path);
  const next = index + delta;
  if (index < 0 || next < 0 || next >= names.length) return;
  [names[index], names[next]] = [names[next], names[index]];
  try {
    await api.setSortOrder(parent, names);
    await loadTree();
    setStatus("Custom order saved.");
  } catch (error) {
    setStatus(errText(error));
  }
}

function compareNames(a: string, b: string): number {
  const aLower = a.toLowerCase();
  const bLower = b.toLowerCase();
  if (aLower < bLower) return -1;
  if (aLower > bLower) return 1;
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

async function sortAlphabetically(parent: string): Promise<void> {
  if (!featureOn("sortAndOrder") || !featureOn("sortAndOrder.sortButton")) return;
  const folder = parent ? findNode(state.tree, parent) : null;
  if (parent && !folder) {
    setStatus("That folder is no longer available.");
    return;
  }
  const names = (folder ? folder.children ?? [] : state.tree)
    .map((node) => node.name)
    .sort(compareNames);
  try {
    await api.setSortOrder(parent, names);
    await loadTree();
    setStatus("Sorted alphabetically.");
  } catch (error) {
    setStatus(errText(error));
  }
}

async function resetOrder(parent: string): Promise<void> {
  if (!featureOn("sortAndOrder") || !featureOn("sortAndOrder.resetAction")) return;
  try {
    await api.setSortOrder(parent, []);
    await loadTree();
    setStatus("Custom order reset.");
  } catch (error) {
    setStatus(errText(error));
  }
}

function showContextMenu(
  x: number,
  y: number,
  node: TreeNode | null,
  source: string | null = null
): void {
  els.contextMenu.textContent = "";
  state.menuReturnFocus = document.activeElement;
  const add = (
    label: string,
    action: () => unknown,
    danger: boolean = false,
    disabled: boolean = false
  ): void => {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("role", "menuitem");
    button.textContent = label;
    if (danger) button.className = "danger";
    button.disabled = disabled;
    button.addEventListener("click", async () => {
      hideContextMenu();
      await action();
    });
    els.contextMenu.append(button);
  };
  const separator = (): void =>
    els.contextMenu.append(document.createElement("hr"));

  const can = (id: string): boolean => featureOn(id);
  const rule = (): void => {
    if (els.contextMenu.children.length) separator();
  };

  if (!node) {
    if (can("createDelete.newFile")) add("New file…", () => createItem("", false));
    if (can("createDelete.newFolder")) add("New folder…", () => createItem("", true));
    if (can("sortAndOrder.sortButton")) {
      add("Sort alphabetically", () => sortAlphabetically(""));
    }
    if (can("sortAndOrder.resetAction")) {
      rule();
      add("Reset custom order", () => resetOrder(""));
    }
  } else if (node.isDir) {
    if (can("createDelete.newFile")) add("New file…", () => createItem(node.path, false));
    if (can("createDelete.newFolder")) add("New folder…", () => createItem(node.path, true));
    if (can("sortAndOrder.sortButton")) {
      add("Sort alphabetically", () => sortAlphabetically(node.path));
    }
    if (can("sortAndOrder.dragMove")) {
      if (node.path.includes("/")) {
        add("Move to repository root", () => movePath(node.path, ""));
      }
    }
    if (can("sortAndOrder.dragReorder")) {
      const siblings = siblingNodes(node);
      const index = siblings.findIndex((sibling) => sibling.path === node.path);
      add("Move up", () => moveNode(node, -1), false, index <= 0);
      add("Move down", () => moveNode(node, 1), false, index === siblings.length - 1);
    }
    if (can("sortAndOrder.resetAction")) {
      add("Reset custom order", () => resetOrder(node.path));
    }
    if (can("createDelete.deleteAction")) {
      rule();
      add("Delete folder…", () => deleteItem(node), true);
    }
  } else {
    add("Open", () => openFile(node.path));
    add("Properties…", () => showProperties(node.path));
    if (can("revisions.contextAction")) {
      add("Show revisions…", () => showRevisions(node.path));
    }
    if (can("pinned.contextActions")) {
      const pinned = state.pins.includes(node.path);
      if (source === "pinned") {
        add("Unpin from Pinned", () => togglePin(node.path));
      } else {
        add(pinned ? "Unpin" : "Pin", () => togglePin(node.path));
      }
    }
    if (source === "recent" && can("recentFiles.removeAction")) {
      add("Remove from Recent", () => removeRecent(node.path));
    }
    if (source) {
      add("Reveal in repository", () => revealInTree(node.path));
    }
    if (can("tags.contextAction")) {
      add("Edit tags…", () => editTags(node.path));
    }
    if (can("sortAndOrder.sortButton")) {
      add("Sort alphabetically", () => sortAlphabetically(parentOf(node.path)));
    }
    if (can("sortAndOrder.dragMove")) {
      if (node.path.includes("/")) {
        add("Move to repository root", () => movePath(node.path, ""));
      }
    }
    if (can("sortAndOrder.dragReorder")) {
      const siblings = siblingNodes(node);
      const index = siblings.findIndex((sibling) => sibling.path === node.path);
      add("Move up", () => moveNode(node, -1), false, index <= 0);
      add("Move down", () => moveNode(node, 1), false, index === siblings.length - 1);
    }
    if (can("sortAndOrder.resetAction")) {
      add("Reset custom order", () => resetOrder(parentOf(node.path)));
    }
    if (can("createDelete.deleteAction")) {
      rule();
      add("Delete file…", () => deleteItem(node), true);
    }
  }

  if (node) {
    separator();
    appendColorMenu(
      els.contextMenu,
      { path: node.path, isDir: node.isDir },
      { setStatus }
    );
  }

  if (!els.contextMenu.querySelector("button")) {
    els.contextMenu.hidden = true;
    els.contextMenu.textContent = "";
    return;
  }

  els.contextMenu.hidden = false;
  const rect = els.contextMenu.getBoundingClientRect();
  const left = Math.min(x, window.innerWidth - rect.width - 8);
  const top = Math.min(y, window.innerHeight - rect.height - 8);
  els.contextMenu.style.left = `${Math.max(8, left)}px`;
  els.contextMenu.style.top = `${Math.max(8, top)}px`;
  els.contextMenu.querySelector("button")?.focus();
}

function showFileContextMenu(x: number, y: number): void {
  els.contextMenu.textContent = "";
  state.menuReturnFocus = document.activeElement;
  const add = (label: string, action: () => unknown): void => {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("role", "menuitem");
    button.textContent = label;
    button.addEventListener("click", async () => {
      hideContextMenu();
      await action();
    });
    els.contextMenu.append(button);
  };
  const path = state.currentFile!.path;
  add("Properties…", () => showProperties(path));
  if (featureOn("revisions") && featureOn("revisions.contextAction")) {
    add("Show revisions…", () => showRevisions(path));
  }
  add("Copy full path", () => copyText(state.repository ? `${state.repository.path}\\${path.replaceAll("/", "\\")}` : path));
  els.contextMenu.append(document.createElement("hr"));
  appendColorMenu(els.contextMenu, { path, isDir: false }, { setStatus });
  els.contextMenu.hidden = false;
  const rect = els.contextMenu.getBoundingClientRect();
  const left = Math.min(x, window.innerWidth - rect.width - 8);
  const top = Math.min(y, window.innerHeight - rect.height - 8);
  els.contextMenu.style.left = `${Math.max(8, left)}px`;
  els.contextMenu.style.top = `${Math.max(8, top)}px`;
  els.contextMenu.querySelector("button")?.focus();
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    setStatus("Path copied.");
  } catch {
    setStatus("The path could not be copied.");
  }
}

function appMenuRoots(): AppMenuRoot[] {
  return [
    { trigger: els.menuApplication, panel: els.applicationMenu },
    { trigger: els.menuEdit, panel: els.editMenu },
  ].filter((root) => root.trigger && root.panel);
}

function menuItems(panel: HTMLElement): HTMLButtonElement[] {
  return [
    ...panel.querySelectorAll<HTMLButtonElement>(".menu-item:not(:disabled)"),
  ];
}

function openAppMenu(
  root: AppMenuRoot,
  { focusFirst = false }: { focusFirst?: boolean } = {}
): void {
  if (!root || (root.trigger === els.menuEdit && !state.settings.layoutMenuTitlebar)) {
    return;
  }
  if (root.panel.hidden === false) {
    refreshMenuState();
    return;
  }
  const switching = Boolean(state.openMenu);
  const editorFocused = switching
    ? state.menuWasEditorFocused
    : state.menuFocusCaptured || (state.editor?.hasFocus() ?? false);
  closeMenus();
  state.menuFocusCaptured = false;
  state.openMenu = root;
  state.menuWasEditorFocused = editorFocused;
  root.panel.hidden = false;
  root.trigger.setAttribute("aria-expanded", "true");
  refreshMenuState();
  if (focusFirst) {
    const first = menuItems(root.panel)[0];
    first?.focus();
  }
}

function closeMenus(
  { restoreFocus = false }: { restoreFocus?: boolean } = {}
): void {
  for (const root of appMenuRoots()) {
    root.panel.hidden = true;
    root.trigger.setAttribute("aria-expanded", "false");
  }
  const open = state.openMenu;
  state.openMenu = null;
  if (!restoreFocus) return;
  if (state.menuWasEditorFocused && state.editor) {
    state.editor.focus();
  } else if (open?.trigger) {
    open.trigger.focus();
  }
}

function refreshMenuState(): void {
  const panel = els.editMenu;
  if (!panel) return;
  const editor = state.editor;
  const editorFocused = state.openMenu
    ? state.menuWasEditorFocused
    : (editor?.hasFocus() ?? false);
  const selection = editor?.selection?.();
  const hasSelection = Boolean(selection && selection.from !== selection.to);
  const repoUndoEnabled =
    featureOn("repositoryUndo") &&
    featureOn("repositoryUndo.buttons") &&
    Boolean(state.undoInfo.undoLabel) &&
    !state.undoBusy;
  const repoRedoEnabled =
    featureOn("repositoryUndo") &&
    featureOn("repositoryUndo.buttons") &&
    Boolean(state.undoInfo.redoLabel) &&
    !state.undoBusy;
  const editorUndoEnabled = Boolean(editor && editorFocused && editor.canUndo());
  const editorRedoEnabled = Boolean(editor && editorFocused && editor.canRedo());
  const states = {
    undo: editorUndoEnabled || repoUndoEnabled,
    redo: editorRedoEnabled || repoRedoEnabled,
    find: Boolean(editor || state.repository),
    replace: Boolean(editor),
    "find-files": Boolean(state.repository),
    cut: Boolean(editor && hasSelection),
    copy: Boolean(editor && hasSelection),
    paste: Boolean(editor),
    delete: Boolean(editor && hasSelection),
    "select-all": Boolean(editor),
  };
  for (const [command, enabled] of Object.entries(states)) {
    const item = panel.querySelector<HTMLButtonElement>(
      `[data-edit-command="${command}"]`
    );
    if (item) item.disabled = !enabled;
  }
  const undoItem = panel.querySelector<HTMLButtonElement>(
    '[data-edit-command="undo"]'
  );
  if (undoItem) {
    undoItem.title = editorUndoEnabled
      ? "Undo the last edit"
      : state.undoInfo.undoLabel
        ? `Undo ${state.undoInfo.undoLabel}`
        : "Nothing to undo";
  }
  const redoItem = panel.querySelector<HTMLButtonElement>(
    '[data-edit-command="redo"]'
  );
  if (redoItem) {
    redoItem.title = editorRedoEnabled
      ? "Redo the last edit"
      : state.undoInfo.redoLabel
        ? `Redo ${state.undoInfo.redoLabel}`
        : "Nothing to redo";
  }
}

function runAppMenuCommand(command: string): void {
  switch (command) {
    case "open-repository":
      chooseRepository();
      break;
    case "save":
      saveCurrent();
      break;
    case "close-file":
      closeCurrentFile();
      break;
    case "settings":
      openSettings();
      break;
    case "quit":
      getCurrentWindow().close().catch(() => {});
      break;
  }
}

function runEditCommand(command: string): void {
  const editor = state.editor;
  switch (command) {
    case "undo":
      if (state.menuWasEditorFocused && editor?.canUndo()) editor.undo();
      else undo();
      break;
    case "redo":
      if (state.menuWasEditorFocused && editor?.canRedo()) editor.redo();
      else redo();
      break;
    case "find":
      if (editor) editor.find();
      else focusSearch();
      break;
    case "replace":
      editor?.replace();
      break;
    case "find-files":
      focusSearch();
      break;
    case "cut":
      editor?.cut();
      break;
    case "copy":
      editor?.copy();
      break;
    case "paste":
      editor?.paste();
      break;
    case "delete":
      editor?.deleteSelection();
      break;
    case "select-all":
      editor?.selectAll();
      break;
    case "wrap":
      toggleWrap();
      break;
  }
  updateControls();
}

function switchAppMenu(root: AppMenuRoot, direction: number): void {
  const roots = appMenuRoots();
  const index = roots.indexOf(root);
  if (index === -1) return;
  const next = roots[(index + direction + roots.length) % roots.length];
  openAppMenu(next, { focusFirst: true });
}

function wireMenus(): void {
  for (const root of appMenuRoots()) {
    const { trigger, panel } = root;
    trigger.addEventListener("pointerdown", () => {
      state.menuFocusCaptured = state.editor?.hasFocus() ?? false;
      state.menuWasEditorFocused = state.menuFocusCaptured;
    });
    trigger.addEventListener("click", (event) => {
      event.stopPropagation();
      if (!panel.hidden) {
        closeMenus({ restoreFocus: true });
        return;
      }
      openAppMenu(root);
    });
    trigger.addEventListener("pointerenter", () => {
      if (state.openMenu && state.openMenu !== root) openAppMenu(root);
    });
    trigger.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        if (panel.hidden) openAppMenu(root, { focusFirst: true });
        else menuItems(panel)[0]?.focus();
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        switchAppMenu(root, event.key === "ArrowLeft" ? -1 : 1);
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeMenus({ restoreFocus: true });
      }
    });
    panel.addEventListener("click", (event) => {
      if (!(event.target instanceof Element)) return;
      const item = event.target.closest<HTMLButtonElement>(".menu-item");
      if (!item || item.disabled) return;
      event.stopPropagation();
      const editCommand = item.dataset.editCommand;
      const appCommand = item.dataset.menuCommand;
      closeMenus();
      if (editCommand) runEditCommand(editCommand);
      else if (appCommand) runAppMenuCommand(appCommand);
    });
    panel.addEventListener("keydown", (event) => {
      const items = menuItems(panel);
      const active = document.activeElement;
      const index =
        active instanceof HTMLButtonElement ? items.indexOf(active) : -1;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        items[Math.min(items.length - 1, index + 1)]?.focus();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        items[Math.max(0, index - 1)]?.focus();
      } else if (event.key === "Home") {
        event.preventDefault();
        items[0]?.focus();
      } else if (event.key === "End") {
        event.preventDefault();
        items[items.length - 1]?.focus();
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        switchAppMenu(root, event.key === "ArrowLeft" ? -1 : 1);
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeMenus({ restoreFocus: true });
      } else if (event.key === "Tab") {
        closeMenus();
      }
    });
  }
  document.addEventListener("click", (event) => {
    if (!state.openMenu) return;
    if (event.target instanceof Element && event.target.closest(".app-menu-bar")) {
      return;
    }
    closeMenus();
  });
}

function hideContextMenu(): void {
  closeColorMenu();
  els.contextMenu.hidden = true;
  els.contextMenu.textContent = "";
  const returnFocus = state.menuReturnFocus;
  state.menuReturnFocus = null;
  if (
    returnFocus?.isConnected &&
    (returnFocus instanceof HTMLElement || returnFocus instanceof SVGElement)
  ) {
    returnFocus.focus();
  }
}

function targetFolder(): string {
  if (!state.selected) return "";
  const node = findNode(state.tree, state.selected);
  if (!node) return "";
  return node.isDir ? node.path : parentOf(node.path);
}

async function createItem(
  parent: string,
  isDir: boolean,
  { fromEmpty = false }: { fromEmpty?: boolean } = {}
): Promise<void> {
  if (!state.repository) return;
  const allowed = fromEmpty
    ? featureOn("createDelete") && featureOn("createDelete.emptyNewFile")
    : featureOn("createDelete") &&
      featureOn(isDir ? "createDelete.newFolder" : "createDelete.newFile");
  if (!allowed) return;
  ensureExpanded(parent);
  renderTree();
  let initial = "";
  let error = "";
  for (;;) {
    const name = await promptName({
      title: isDir ? "New folder" : "New file",
      copy: parent ? `Inside ${parent}` : "Inside the repository root",
      label: "Name",
      submit: isDir ? "Create folder" : "Create file",
      initial,
      error,
    });
    if (name === null) return;
    if (!name.trim()) {
      initial = name;
      error = "Enter a name.";
      continue;
    }
    try {
      const created = await api.createItem(parent, name.trim(), isDir);
      await loadTree();
      await refreshOrganization();
      ensureExpanded(created.path);
      state.selected = created.path;
      if (created.isDir) {
        state.expanded.add(created.path);
        renderTree();
        setStatus(`Created folder ${created.path}.`);
      } else {
        await openFile(created.path);
        setStatus(`Created ${created.path}.`);
      }
      return;
    } catch (backendError) {
      initial = name;
      error = errText(backendError);
    }
  }
}

async function deleteItem(node: TreeNode): Promise<void> {
  if (!featureOn("createDelete") || !featureOn("createDelete.deleteAction")) return;
  const kind = node.isDir ? "folder" : "file";
  const affectsCurrent =
    state.currentFile &&
    (state.currentFile.path === node.path ||
      state.currentFile.path.startsWith(`${node.path}/`));
  if (affectsCurrent && !(await resolvePendingChanges())) return;
  const confirmed = await confirmDialog(
    `Move the ${kind} “${node.name}” to the trash?`,
    { title: "Delete", kind: "warning" }
  );
  if (!confirmed) return;
  try {
    await api.deleteItem(node.path);
    if (affectsCurrent) {
      closeEditor();
    }
    if (state.selected === node.path) state.selected = null;
    await loadTree();
    await refreshOrganization();
    setStatus(`Moved ${node.name} to the trash.`);
  } catch (error) {
    setStatus(errText(error));
  }
}

async function togglePin(path: string): Promise<void> {
  if (
    !featureOn("pinned") ||
    !featureOn("pinned.contextActions")
  ) {
    return;
  }
  const pinned = state.pins.includes(path);
  try {
    await api.setPin(path, !pinned);
    await refreshOrganization();
    setStatus(pinned ? `Unpinned ${basename(path)}.` : `Pinned ${basename(path)}.`);
  } catch (error) {
    setStatus(errText(error));
  }
}

async function removeRecent(path: string): Promise<void> {
  if (!featureOn("recentFiles") || !featureOn("recentFiles.removeAction")) {
    return;
  }
  try {
    await api.removeRecent(path);
    await refreshOrganization();
    setStatus(`Removed ${basename(path)} from Recent.`);
  } catch (error) {
    setStatus(errText(error));
  }
}

function revealInTree(path: string): void {
  const node = findNode(state.tree, path);
  if (!node) {
    setStatus("That file is no longer in the repository.");
    return;
  }
  ensureExpanded(path);
  state.selected = path;
  state.pendingTreeFocus = path;
  renderTree();
  setStatus(`Revealed ${basename(path)} in the repository tree.`);
}

function remapExpanded(oldPath: string, newPath: string): void {
  const next = new Set<string>();
  for (const path of state.expanded) {
    next.add(
      isPathWithin(path, oldPath)
        ? `${newPath}${path.slice(oldPath.length)}`
        : path
    );
  }
  state.expanded = next;
}

function colorFileName(): void {
  if (!state.currentFile) return;
  decorateTreeEntry(els.fileGlyph, els.fileName, state.currentFile.path, false);
}

function remapCurrentFile(oldPath: string, newPath: string): void {
  if (!state.currentFile || !isPathWithin(state.currentFile.path, oldPath)) return;
  state.currentFile.path = `${newPath}${state.currentFile.path.slice(oldPath.length)}`;
  state.currentFile.name = basename(state.currentFile.path);
  els.fileName.textContent = state.currentFile.name;
  setFileGlyph(els.fileGlyph, state.currentFile.path);
  decorateTreeEntry(els.fileGlyph, els.fileName, state.currentFile.path, false);
  els.filePathTip.textContent = state.currentFile.path;
  els.filePathTip.title = parentOf(state.currentFile.path)
    ? `${parentOf(state.currentFile.path)}/`
    : "";
  updateTitle();
}

async function movePath(
  sourcePath: string,
  targetParent: string
): Promise<void> {
  if (!featureOn("sortAndOrder") || !featureOn("sortAndOrder.dragMove")) return;
  if (state.saving || state.moving) return;
  if (sourcePath === targetParent || isPathWithin(targetParent, sourcePath)) {
    setStatus("A folder cannot be moved into itself.");
    return;
  }
  if (parentOf(sourcePath) === targetParent) return;
  state.moving = true;
  try {
    const newPath = await api.moveItem(sourcePath, targetParent);
    remapExpanded(sourcePath, newPath);
    remapCurrentFile(sourcePath, newPath);
    state.selected = newPath;
    await loadTree();
    ensureExpanded(newPath);
    if (findNode(state.tree, newPath)?.isDir) state.expanded.add(newPath);
    renderTree();
    await refreshOrganization();
    setStatus(`Moved ${basename(newPath)}.`);
  } catch (error) {
    setStatus(errText(error));
  } finally {
    state.moving = false;
  }
}

async function editTags(path: string): Promise<void> {
  if (!featureOn("tags") || !featureOn("tags.contextAction")) return;
  const current = (state.tags.get(path) ?? []).join(", ");
  const value = await promptTags(current);
  if (value === null) return;
  const tags = value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
  try {
    await api.setTags(path, tags);
    await refreshOrganization();
    setStatus(`Tags updated for ${basename(path)}.`);
  } catch (error) {
    setStatus(errText(error));
  }
}

async function showRevisions(path: string): Promise<void> {
  if (!featureOn("revisions") || !featureOn("revisions.contextAction")) return;
  try {
    const revisions = await api.listRevisions(path);
    els.revisionsCopy.textContent = path;
    els.revisionsList.textContent = "";
    els.revisionsEmpty.hidden = revisions.length > 0;
    for (const revision of revisions) {
      const li = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      const date = document.createElement("span");
      date.textContent = formatDate(revision.modifiedMs) || revision.id;
      const size = document.createElement("span");
      size.textContent = formatBytes(revision.size);
      button.append(date, size);
      button.addEventListener("click", async () => {
        const confirmed = await confirmDialog(
          `Restore the revision from ${date.textContent}? The current file is saved as a revision first.`,
          { title: "Restore revision", kind: "warning" }
        );
        if (!confirmed) return;
        if (state.currentFile?.path === path && !(await resolvePendingChanges())) {
          return;
        }
        try {
          await api.restoreRevision(path, revision.id);
          if (state.currentFile?.path === path) {
            await reloadCurrent(true);
            setNotice("Revision restored.", "info");
          } else {
            setStatus("Revision restored.");
          }
          els.revisionsDialog.close();
        } catch (error) {
          setStatus(errText(error));
        }
      });
      li.append(button);
      els.revisionsList.append(li);
    }
    els.revisionsDialog.showModal();
  } catch (error) {
    setStatus(errText(error));
  }
}

/* ------------------------------------------------------------------ */
/* Files and editor                                                    */
/* ------------------------------------------------------------------ */

/** Encoding, line endings, size, and counts for a file.
 *  Uses the live editor text when the file on screen is the one asked for. */
async function showProperties(path: string): Promise<void> {
  let file: FileRead;
  try {
    file = await api.readFile(path);
  } catch (error) {
    setStatus(errText(error));
    return;
  }
  const live = state.currentFile?.path === file.path && state.editor;
  const content = live && state.editor ? state.editor.getValue() : file.content ?? "";
  const size =
    live && state.currentFile && state.currentFile.size != null
      ? state.currentFile.size
      : file.size;
  const words = countWords(content);
  const chars = content.replace(/\s/g, "").length;
  const lines = content ? content.split(/\r\n|\r|\n/).length : 0;
  const rows: [string, string | null | undefined][] = [
    ["Name", file.name],
    ["Location", `${state.repository?.path ?? ""}${parentOf(file.path) ? `\\${parentOf(file.path).replaceAll("/", "\\")}` : ""}`],
    ["Encoding", file.encodingLabel],
    ["Line endings", file.eolLabel],
    ["Size", formatBytes(size ?? 0)],
    ["Words", formatCount(words)],
    ["Characters", `${formatCount(chars)} (without spaces)`],
    ["Lines", formatCount(lines)],
    ["Modified", formatDate(file.modifiedMs)],
  ];
  els.propertiesList.textContent = "";
  for (const [label, value] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = value ?? "";
    els.propertiesList.append(dt, dd);
  }
  els.propertiesDialog.showModal();
}

function askUnsavedChanges(): Promise<string> {
  return new Promise<string>((resolve) => {
    const name = state.currentFile ? basename(state.currentFile.path) : "the open file";
    els.unsavedCopy.textContent = `Save changes to ${name} before continuing?`;
    els.unsavedDialog.returnValue = "";
    const onClose = (): void => {
      els.unsavedDialog.removeEventListener("close", onClose);
      resolve(els.unsavedDialog.returnValue || "cancel");
    };
    els.unsavedDialog.addEventListener("close", onClose);
    // showModal() throws if another dialog is already modal; close those first.
    document.querySelectorAll<HTMLDialogElement>("dialog[open]").forEach((dialog) => {
      if (dialog !== els.unsavedDialog) dialog.close();
    });
    if (els.unsavedDialog.open) {
      els.unsavedDialog.close();
    }
    els.unsavedDialog.showModal();
    setTimeout(() => els.unsavedSave.focus(), 0);
  });
}

async function resolvePendingChanges(): Promise<boolean> {
  if (!state.dirty) return true;
  clearAutosave();
  const choice = await askUnsavedChanges();
  if (choice === "cancel") {
    scheduleAutosave();
    return false;
  }
  if (choice === "save") {
    const saved = await saveCurrent();
    if (!saved) scheduleAutosave();
    return saved;
  }
  return true;
}

async function openFile(
  path: string,
  line: number | null = null
): Promise<boolean> {
  if (!state.repository) return false;
  if (state.currentFile?.path === path) {
    if (line) state.editor?.openAtLine(line);
    ensureExpanded(path);
    renderTree();
    return true;
  }
  try {
    const file = await api.readFile(path);
    if (file.external) {
      if (!featureOn("externalFiles") || !featureOn("externalFiles.openDefaultApp")) {
        setStatus("Opening non-text files outside Plainfold is turned off.");
        return false;
      }
      state.selected = path;
      ensureExpanded(path);
      renderTree();
      await api.openExternal(path);
      await refreshOrganization();
      setStatus(`Opened ${basename(path)} in its default app.`);
      return true;
    }
    if (!(await resolvePendingChanges())) return false;
    mountFile(file, line);
    ensureExpanded(path);
    state.selected = path;
    renderTree();
    await refreshOrganization();
    return true;
  } catch (error) {
    setStatus(errText(error));
    return false;
  }
}

function mountFile(file: FileRead, line: number | null = null): void {
  closeEditor({ silent: true });
  state.currentFile = {
    path: file.path,
    name: file.name,
    encoding: file.encoding,
    encodingLabel: file.encodingLabel,
    eol: file.eol,
    eolLabel: file.eolLabel,
    readOnly: file.readOnly,
    size: file.size,
    modifiedMs: file.modifiedMs,
  };
  state.dirty = false;
  state.diskContent = file.content;
  els.emptyState.hidden = true;
  els.editorPane.hidden = false;
  els.fileName.textContent = file.name;
  setFileGlyph(els.fileGlyph, file.path);
  decorateTreeEntry(els.fileGlyph, els.fileName, file.path, false);
  els.filePathTip.textContent = file.path;
  els.filePathTip.title = parentOf(file.path) ? `${parentOf(file.path)}/` : "";
  updateFileStats(file.content, file.size);
  updateTitle();
  setNotice(file.notice ?? "", file.readOnly ? "warn" : "info");
  renderFileTags();
  updateControls();
  updateTitle();

  state.editor?.destroy();
  els.editor.textContent = "";
  state.editor = createEditor({
    parent: els.editor,
    doc: file.content,
    path: file.path,
    readOnly: file.readOnly,
    wrap: state.wrap,
    tabWidth: state.settings.tabWidth,
    theme: editorThemeName(),
    syntaxHighlighting: featureOn("syntaxHighlighting.editor"),
    onChange: markDirty,
    onSave: saveCurrent,
    onSearch: () => state.editor?.find(),
    onFindFiles: focusSearch,
    onOpenLink: (path) => openFile(path),
    onUndo: undoFromShortcut,
    onRedo: redoFromShortcut,
  });
  if (line) state.editor.openAtLine(line);
  else state.editor.focus();
  setStatus(file.readOnly ? "Opened read-only." : "Opened.");
}

/** Closes the open file, asking about unsaved changes before letting it go. */
async function closeCurrentFile(
  { silent = false }: { silent?: boolean } = {}
): Promise<boolean> {
  if (!state.currentFile) return false;
  const name = state.currentFile.name;
  const path = state.currentFile.path;
  if (!(await resolvePendingChanges())) return false;
  // Saving or cancelling inside the dialog may already have moved on.
  if (state.currentFile?.path !== path) return true;
  closeEditor({ silent: true });
  if (state.selected === path) state.selected = null;
  renderTree();
  updateControls();
  if (!silent) setStatus(`Closed ${name}.`);
  return true;
}

function closeEditor({ silent = false }: { silent?: boolean } = {}): void {
  clearAutosave();
  state.autosavePaused = false;
  state.editor?.destroy();
  state.editor = null;
  state.currentFile = null;
  state.dirty = false;
  state.diskContent = null;
  els.editor.textContent = "";
  els.editorPane.hidden = true;
  els.fileTags.textContent = "";
  els.fileName.textContent = "";
  els.fileName.style.removeProperty("color");
  setFileGlyph(els.fileGlyph, null);
  els.filePathTip.textContent = "";
  els.filePathTip.title = "";
  updateFileStats("", 0);
  setNotice("");
  updateControls();
  updateTitle();
  if (!silent) setStatus("Ready.");
}

function clearAutosave(): void {
  if (state.autosaveTimer !== null) {
    clearTimeout(state.autosaveTimer);
    state.autosaveTimer = null;
  }
}

function scheduleAutosave(): void {
  if (!featureOn("autosave") || !featureOn("autosave.engine")) return;
  if (state.autosavePaused || !state.dirty) return;
  if (!state.settings.autosaveEnabled) return;
  clearAutosave();
  const seconds = Math.min(
    3600,
    Math.max(1, Number(state.settings.autosaveIdleSecs) || 20)
  );
  state.autosaveTimer = setTimeout(runAutosave, seconds * 1000);
}

async function runAutosave(): Promise<void> {
  state.autosaveTimer = null;
  if (!featureOn("autosave") || !featureOn("autosave.engine")) return;
  if (state.autosavePaused || !state.dirty) return;
  const saved = await saveCurrent({ automatic: true });
  if (!saved && state.dirty) scheduleAutosave();
}

function markDirty(): void {
  if (!state.currentFile || state.currentFile.readOnly) return;
  updateFileStats(state.editor?.getValue() ?? "", state.currentFile.size);
  if (!state.dirty) {
    state.dirty = true;
    updateControls();
    updateTitle();
    setStatus("Unsaved changes.");
  }
  scheduleAutosave();
}

async function saveCurrent(
  options: { automatic?: boolean } = {}
): Promise<boolean> {
  const automatic = options?.automatic === true;
  if (!state.currentFile) return false;
  if (state.currentFile.readOnly) {
    setStatus("This file is read-only.");
    return false;
  }
  if (state.saving) return false;
  if (
    state.editor &&
    state.diskContent !== null &&
    state.editor.getValue() === state.diskContent
  ) {
    // Nothing changed on screen, so there is nothing to write.
    state.dirty = false;
    clearAutosave();
    updateControls();
    updateTitle();
    return true;
  }
  state.saving = true;
  els.saveButton.disabled = true;
  try {
    const outcome = await api.saveFile(
      state.currentFile.path,
      state.editor?.getValue() ?? "",
      state.currentFile.encoding,
      state.currentFile.eol
    );
    state.currentFile.size = outcome.size;
    state.currentFile.modifiedMs = outcome.modifiedMs;
    state.diskContent = state.editor?.getValue() ?? "";
    state.dirty = false;
    clearAutosave();
    state.autosavePaused = false;
    updateFileStats(state.editor?.getValue() ?? "", outcome.size);
    updateControls();
    updateTitle();
    setStatus(automatic ? "Saved automatically." : "Saved.");
    refreshUndoState();
    return true;
  } catch (error) {
    setNotice(errText(error), "warn");
    setStatus("The file could not be saved.");
    return false;
  } finally {
    state.saving = false;
    updateControls();
  }
}

async function reloadCurrent(silent: boolean = false): Promise<void> {
  if (!state.currentFile) return;
  const line = state.editor
    ? state.editor.view.state.doc.lineAt(state.editor.view.state.selection.main.head).number
    : null;
  try {
    const file = await api.readFile(state.currentFile.path);
    mountFile(file, line);
    if (!silent) setNotice("Reloaded from disk.", "info");
    await refreshOrganization();
  } catch (error) {
    if (!state.dirty && /no longer exists/i.test(errText(error))) {
      closeEditor({ silent: true });
      setStatus("The open file was removed outside Plainfold.");
      updateControls();
    } else {
      setNotice("The open file could not be reloaded from disk.", "warn");
    }
  }
}

function renderFileTags(): void {
  els.fileTags.textContent = "";
  if (!state.currentFile) return;
  const tags = state.tags.get(state.currentFile.path) ?? [];
  for (const tag of tags) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tag-chip";
    button.textContent = tag;
    button.title = `Filter the tree by ${tag}`;
    button.addEventListener("click", () => {
      if (!featureOn("tags") || !featureOn("tags.filterBar")) return;
      state.tagFilter = tag;
      renderTagFilter();
      renderTree();
      updateControls();
    });
    els.fileTags.append(button);
  }
}

/* ------------------------------------------------------------------ */
/* Undo and redo                                                       */
/* ------------------------------------------------------------------ */

async function refreshUndoState(): Promise<void> {
  if (!state.repository) {
    state.undoInfo = { undoLabel: null, redoLabel: null };
    updateControls();
    return;
  }
  try {
    state.undoInfo = await api.undoState();
  } catch {
    state.undoInfo = { undoLabel: null, redoLabel: null };
  }
  updateControls();
}

/** Text as it is on disk right now, used as the redo target for an edit. */
function diskText(): string {
  return state.diskContent ?? "";
}

async function undo(): Promise<void> {
  if (!featureOn("repositoryUndo")) return;
  if (!state.repository || state.undoBusy) return;
  if (state.currentFile && state.dirty) {
    if (state.currentFile.readOnly) {
      setStatus("This file is read-only.");
      return;
    }
    state.undoBusy = true;
    try {
      state.editor?.replaceDoc(diskText());
      state.dirty = false;
      clearAutosave();
      state.autosavePaused = false;
      updateControls();
      updateTitle();
      setStatus("Reverted the unsaved edits.");
      await saveCurrent();
    } finally {
      state.undoBusy = false;
      updateControls();
    }
    return;
  }
  if (!state.undoInfo.undoLabel) {
    setStatus("There is nothing to undo.");
    return;
  }
  const before = state.undoInfo.undoLabel;
  const currentPath = state.currentFile?.path ?? null;
  state.undoBusy = true;
  try {
    const message = await api.undo();
    await afterUndoStep(currentPath);
    setStatus(message || `Undid ${before}.`);
  } catch (error) {
    setStatus(errText(error));
    await refreshUndoState();
  } finally {
    state.undoBusy = false;
    updateControls();
  }
}

async function redo(): Promise<void> {
  if (!featureOn("repositoryUndo")) return;
  if (!state.repository || state.undoBusy || !state.undoInfo.redoLabel) return;
  const currentPath = state.currentFile?.path ?? null;
  state.undoBusy = true;
  try {
    const message = await api.redo();
    await afterUndoStep(currentPath);
    setStatus(message);
  } catch (error) {
    setStatus(errText(error));
  } finally {
    state.undoBusy = false;
    updateControls();
  }
}

/** Editor shortcuts must not reach repository undo when that control is off. */
function undoFromShortcut(): boolean {
  if (!featureOn("repositoryUndo") || !featureOn("repositoryUndo.shortcuts")) {
    return false;
  }
  void undo();
  return true;
}

function redoFromShortcut(): boolean {
  if (!featureOn("repositoryUndo") || !featureOn("repositoryUndo.shortcuts")) {
    return false;
  }
  void redo();
  return true;
}

/** Bring the tree, the open editor and the organization lists back in step
 *  with the repository after a step was undone or redone. */
async function afterUndoStep(previousPath: string | null): Promise<void> {
  await loadTree();
  await refreshOrganization();
  await refreshUndoState();
  await syncEditorWithDisk(previousPath);
}

async function syncEditorWithDisk(
  previousPath: string | null
): Promise<void> {
  if (!state.currentFile) return;
  const path = state.currentFile.path;
  const found = findNode(state.tree, path);
  if (!found) {
    // The undo may have given the item back under a different name.
    const restored =
      previousPath && findNode(state.tree, previousPath) ? previousPath : null;
    if (restored) {
      await openFile(restored);
    } else {
      closeEditor({ silent: true });
      setStatus("The open file is no longer in the repository.");
    }
    return;
  }
  if (found.isDir) return;
  try {
    const file = await api.readFile(path);
    state.diskContent = file.content;
    if (state.dirty || file.external) return;
    if ((state.editor?.getValue() ?? "") !== file.content) {
      const line = state.editor
        ? state.editor.view.state.doc.lineAt(state.editor.view.state.selection.main.head)
            .number
        : null;
      mountFile(file, line);
    }
  } catch (error) {
    setStatus(errText(error));
    return;
  }
  state.selected = path;
  ensureExpanded(path);
  renderTree();
}

function toggleWrap(): void {
  if (!featureOn("wrap") || !featureOn("wrap.toggle")) return;
  state.wrap = !state.wrap;
  writeWrapSetting(state.wrap);
  syncWrapControls();
  state.editor?.setWrap(state.wrap);
}

/** Keep the toolbar button and the Edit > Word Wrap check in step. */
function syncWrapControls(): void {
  els.wrapToggle.textContent = state.wrap ? "Wrap on" : "Wrap off";
  els.wrapToggle.setAttribute("aria-pressed", String(state.wrap));
  els.menuWrap?.setAttribute("aria-checked", String(state.wrap));
}

/* ------------------------------------------------------------------ */
/* Search                                                              */
/* ------------------------------------------------------------------ */

function focusSearch(): void {
  if (
    !featureOn("search") ||
    !featureOn("search.toolbar") ||
    !featureOn("search.shortcut")
  ) {
    return;
  }
  els.search.focus();
  els.search.select();
}

function hideResults(): void {
  state.searchSequence += 1;
  els.searchResults.hidden = true;
  els.resultsList.textContent = "";
  els.resultsEmpty.hidden = true;
}

async function runSearch(): Promise<void> {
  if (
    !featureOn("search") ||
    !featureOn("search.toolbar") ||
    !featureOn("search.results")
  ) {
    return;
  }
  const query = els.search.value.trim();
  if (!query) {
    hideResults();
    return;
  }
  const sequence = ++state.searchSequence;
  try {
    const hits = await api.search(query);
    if (sequence !== state.searchSequence) return;
    renderResults(hits);
  } catch (error) {
    if (sequence !== state.searchSequence) return;
    els.resultsList.textContent = "";
    els.resultsEmpty.hidden = false;
    els.resultsEmpty.textContent = errText(error);
    els.searchResults.hidden = false;
  }
}

function renderResults(hits: SearchHit[]): void {
  if (!featureOn("search.results")) {
    hideResults();
    return;
  }
  els.resultsList.textContent = "";
  els.resultsEmpty.hidden = hits.length > 0;
  els.resultsEmpty.textContent = "No matches.";
  for (const hit of hits) {
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    const title = document.createElement("div");
    title.className = "result-title";
    const name = document.createElement("span");
    name.className = "result-name";
    name.textContent = basename(hit.path);
    decorateLabel(name, hit.path);
    const path = document.createElement("span");
    path.className = "result-path";
    path.textContent = hit.path;
    title.append(name, path);
    button.append(title);
    if (hit.line) {
      const line = document.createElement("div");
      line.className = "result-line";
      const number = document.createElement("span");
      number.className = "line-number";
      number.textContent = `L${hit.line}`;
      const text = document.createElement("span");
      text.textContent = hit.lineText || "";
      line.append(number, text);
      button.append(line);
    }
    button.addEventListener("click", async () => {
      const opened = await openFile(hit.path, hit.line ?? null);
      if (opened) hideResults();
    });
    li.append(button);
    els.resultsList.append(li);
  }
  els.searchResults.hidden = false;
}

/* ------------------------------------------------------------------ */
/* Dialogs                                                             */
/* ------------------------------------------------------------------ */

function promptName(options: PromptNameOptions): Promise<string | null> {
  const { title, copy, label, submit, initial, error } = options;
  return new Promise<string | null>((resolve) => {
    els.promptTitle.textContent = title;
    els.promptCopy.textContent = copy;
    els.promptLabel.textContent = label;
    els.promptSubmit.textContent = submit;
    els.promptInput.value = initial ?? "";
    els.promptError.hidden = !error;
    els.promptError.textContent = error ?? "";
    els.promptDialog.returnValue = "";
    const onClose = (): void => {
      els.promptDialog.removeEventListener("close", onClose);
      const accepted = els.promptDialog.returnValue === "default";
      resolve(accepted ? els.promptInput.value : null);
    };
    els.promptDialog.addEventListener("close", onClose);
    els.promptDialog.showModal();
    setTimeout(() => {
      els.promptInput.focus();
      els.promptInput.select();
    }, 0);
  });
}

function promptTags(initial: string): Promise<string | null> {
  return new Promise<string | null>((resolve) => {
    els.tagsInput.value = initial ?? "";
    els.tagsError.hidden = true;
    els.tagsDialog.returnValue = "";
    const onClose = (): void => {
      els.tagsDialog.removeEventListener("close", onClose);
      resolve(els.tagsDialog.returnValue === "default" ? els.tagsInput.value : null);
    };
    els.tagsDialog.addEventListener("close", onClose);
    els.tagsDialog.showModal();
    setTimeout(() => {
      els.tagsInput.focus();
      els.tagsInput.select();
    }, 0);
  });
}

/* ------------------------------------------------------------------ */
/* Short-list limit popup                                              */
/* ------------------------------------------------------------------ */

let limitTarget = "pinned";

function openLimitDialog(target: string): void {
  limitTarget = target === "recent" ? "recent" : "pinned";
  const pinned = limitTarget === "pinned";
  const current = state.settings[pinned ? "pinnedLimit" : "recentLimit"] ?? 5;
  els.limitTitle.textContent = pinned ? "Pinned" : "Recent";
  els.limitCopy.textContent = pinned
    ? "How many pinned files to show in the sidebar."
    : "How many recent files to show in the sidebar.";
  els.limitInput.value = String(current);
  els.limitError.hidden = true;
  els.limitDialog.showModal();
  setTimeout(() => {
    els.limitInput.focus();
    els.limitInput.select();
  }, 0);
}

async function saveLimitFromForm(): Promise<void> {
  const value = Math.round(Number(els.limitInput.value));
  if (!Number.isFinite(value) || value < 1 || value > 100) {
    els.limitError.hidden = false;
    els.limitError.textContent = "Enter a whole number from 1 to 100.";
    return;
  }
  const key = limitTarget === "pinned" ? "pinnedLimit" : "recentLimit";
  if (value === (state.settings[key] ?? 5)) {
    els.limitDialog.close();
    return;
  }
  const settings = { ...state.savedSettings, [key]: value };
  const task = state.settingsSaveChain.then(
    () => api.saveSettings(settings),
    () => api.saveSettings(settings)
  );
  state.settingsSaveChain = task.catch(() => false);
  try {
    const saved = await task;
    els.limitDialog.close();
    const merged = mergeSettingsResponse(settings, saved);
    state.savedSettings = merged;
    applySettings(merged);
    setStatus(
      limitTarget === "pinned"
        ? `Showing ${value} pinned ${value === 1 ? "file" : "files"}.`
        : `Showing ${value} recent ${value === 1 ? "file" : "files"}.`
    );
  } catch (error) {
    els.limitError.hidden = false;
    els.limitError.textContent = errText(error);
  }
}

const SETTING_ELEMENT_IDS: Record<string, string> = {
  theme: "setting-theme",
  accent: "setting-accent",
  contentBackground: "setting-content-background",
  fontFamily: "setting-font-family",
  fontSize: "setting-font-size",
  tabWidth: "setting-tab-width",
  pinnedLimit: "setting-pinned-limit",
  recentLimit: "setting-recent-limit",
  autosaveEnabled: "setting-autosave-enabled",
  autosaveIdleSecs: "setting-autosave-idle",
  revisionHourly: "setting-revision-hourly",
  revisionDaily: "setting-revision-daily",
  revisionWeekly: "setting-revision-weekly",
  revisionMonthly: "setting-revision-monthly",
  revisionYearly: "setting-revision-yearly",
  defaultSort: "setting-sort",
  recentRepositoryLimit: "setting-recent-repository-limit",
};

const SETTING_KEYS_BY_ELEMENT_ID: Record<string, string> = Object.freeze({
  ...Object.fromEntries(
    Object.entries(SETTING_ELEMENT_IDS).map(([key, id]) => [id, key])
  ),
  "setting-default-repository": "defaultRepository",
});

// Field keys are typed as Settings keys so defaults can be read generically.
const SETTINGS_SECTIONS: Record<
  string,
  { fields: (keyof Settings)[]; features: string[] }
> = {
  appearance: {
    fields: [
      "theme",
      "accent",
      "contentBackground",
      "layoutMenuTitlebar",
      "layoutStatusbar",
      "layoutFileActions",
      "fontFamily",
      "fontSize",
    ],
    features: [],
  },
  colors: {
    fields: ["colorIcons"],
    features: [],
  },
  editor: {
    fields: [
      "tabWidth",
      "autosaveEnabled",
      "autosaveIdleSecs",
      "revisionHourly",
      "revisionDaily",
      "revisionWeekly",
      "revisionMonthly",
      "revisionYearly",
    ],
    features: [
      "autosave",
      "revisions",
      "watcher",
      "wrap",
      "syntaxHighlighting",
      "editorStats",
    ],
  },
  sidebar: {
    fields: ["pinnedLimit", "recentLimit", "defaultSort"],
    features: [
      "pinned",
      "recentFiles",
      "tags",
      "treeFilter",
      "sortAndOrder",
      "createDelete",
      "repositoryCounts",
    ],
  },
  search: {
    fields: [],
    features: ["search"],
  },
  repositories: {
    fields: ["recentRepositoryLimit"],
    features: ["recentRepositories"],
  },
  updates: {
    fields: [],
    features: ["updates"],
  },
  features: {
    fields: [],
    features: FEATURE_GROUPS.map((group) => group.id),
  },
  maintenance: {
    fields: [],
    features: [],
  },
  about: {
    fields: [],
    features: ["about"],
  },
};

function settingsElement(
  key: string
): HTMLInputElement | HTMLSelectElement | null {
  const id = SETTING_ELEMENT_IDS[key];
  return id ? $<HTMLInputElement | HTMLSelectElement>(id) : null;
}

function showSettingsError(message: string | null | undefined): void {
  if (!els.settingsError) return;
  if (!message) {
    els.settingsError.hidden = true;
    els.settingsError.textContent = "";
    return;
  }
  els.settingsError.hidden = false;
  els.settingsError.textContent = message;
}

function showSavedIndicator(): void {
  if (!els.settingsSaved) return;
  els.settingsSaved.hidden = false;
  clearTimeout(state.savedIndicatorTimer ?? undefined);
  state.savedIndicatorTimer = setTimeout(() => {
    els.settingsSaved.hidden = true;
  }, 1600);
}

/**
 * Merge a backend settings response over the local object. Fields the server
 * omits (older backends, or client-only v1.2 fields) keep their local values.
 */
function mergeSettingsResponse(
  local: Settings,
  response: unknown
): Settings {
  const merged: Settings = { ...local };
  if (response && typeof response === "object" && !Array.isArray(response)) {
    for (const [key, value] of Object.entries(response)) {
      if (value !== undefined) {
        (merged as unknown as Record<string, unknown>)[key] = value;
      }
    }
  }
  if (!Array.isArray(merged.disabledFeatures)) {
    merged.disabledFeatures = Array.isArray(local.disabledFeatures)
      ? [...local.disabledFeatures]
      : [];
  }
  if (!Array.isArray(merged.recentRepositories)) {
    merged.recentRepositories = Array.isArray(local.recentRepositories)
      ? [...local.recentRepositories]
      : [];
  }
  if (merged.lastRepository === undefined) {
    merged.lastRepository = local.lastRepository ?? null;
  }
  if (merged.recentRepositoryLimit === undefined) {
    merged.recentRepositoryLimit = local.recentRepositoryLimit ?? 8;
  }
  return merged;
}

function clampSettingNumber(
  element: HTMLInputElement | HTMLSelectElement | null,
  min: number,
  max: number,
  fallback: number,
  label: string,
  issues: string[]
): number {
  const raw = element?.value?.trim() ?? "";
  let value = Math.round(Number(raw));
  if (raw === "" || !Number.isFinite(value)) {
    issues.push(`${label} must be a number; using ${fallback}.`);
    return fallback;
  }
  if (value < min || value > max) {
    const clamped = Math.min(max, Math.max(min, value));
    issues.push(`${label} must be from ${min} to ${max}; using ${clamped}.`);
    value = clamped;
  }
  return value;
}

function selectedAccentAreas(): string[] {
  const selected = [
    ...document.querySelectorAll<HTMLInputElement>("[data-accent-area]"),
  ]
    .filter((input) => input.checked)
    .map((input) => input.dataset.accentArea);
  return normalizeAccentAreas(selected);
}

const AUTOSAVE_MAX_SECS = 3600;

/** Split a stored delay into the friendliest whole number and unit. */
function autosaveDelayParts(seconds: number): {
  amount: number;
  unit: string;
} {
  const total = Math.min(
    AUTOSAVE_MAX_SECS,
    Math.max(1, Math.round(Number(seconds) || 20))
  );
  if (total >= 60 && total % 60 === 0) {
    return { amount: total / 60, unit: "minutes" };
  }
  return { amount: total, unit: "seconds" };
}

function syncAutosaveDelayFields(seconds: number): void {
  const { amount, unit } = autosaveDelayParts(seconds);
  if (els.settingAutosaveIdle) els.settingAutosaveIdle.value = String(amount);
  if (els.settingAutosaveUnit) els.settingAutosaveUnit.value = unit;
}

/** Read the delay fields and store the result as seconds. */
function autosaveDelayFromForm(issues: string[]): number {
  const minutes = els.settingAutosaveUnit?.value === "minutes";
  const max = minutes ? 60 : AUTOSAVE_MAX_SECS;
  const amount = clampSettingNumber(
    els.settingAutosaveIdle,
    1,
    max,
    minutes ? 1 : 20,
    minutes ? "Auto Save delay in minutes" : "Auto Save delay in seconds",
    issues
  );
  return Math.min(AUTOSAVE_MAX_SECS, amount * (minutes ? 60 : 1));
}

/** Build a complete settings object from the current dialog fields. */
function buildSettingsFromForm(): { settings: Settings; issues: string[] } {
  const issues: string[] = [];

  const settings: Settings = {
    theme: els.settingTheme?.value ?? "system",
    accent: els.settingAccent?.value ?? "theme",
    contentBackground: els.settingContentBackground?.value ?? "theme",
    accentAreas: selectedAccentAreas(),
    layoutMenuTitlebar: els.settingLayoutMenuTitlebar?.checked ?? true,
    layoutStatusbar: Boolean(els.settingLayoutStatusbar?.checked),
    layoutFileActions: Boolean(els.settingLayoutFileActions?.checked),
    fontFamily: els.settingFontFamily?.value.trim() || "Consolas",
    fontSize: clampSettingNumber(
      els.settingFontSize,
      8,
      48,
      14,
      "Font size",
      issues
    ),
    tabWidth: clampSettingNumber(els.settingTabWidth, 1, 16, 4, "Tab width", issues),
    pinnedLimit: clampSettingNumber(
      els.settingPinnedLimit,
      1,
      100,
      5,
      "Pinned limit",
      issues
    ),
    recentLimit: clampSettingNumber(
      els.settingRecentLimit,
      1,
      100,
      5,
      "Recent limit",
      issues
    ),
    autosaveEnabled: Boolean(els.settingAutosaveEnabled?.checked),
    autosaveIdleSecs: autosaveDelayFromForm(issues),
    revisionHourly: clampSettingNumber(
      els.settingRevisionHourly,
      0,
      1000,
      24,
      "Hourly revisions",
      issues
    ),
    revisionDaily: clampSettingNumber(
      els.settingRevisionDaily,
      0,
      1000,
      7,
      "Daily revisions",
      issues
    ),
    revisionWeekly: clampSettingNumber(
      els.settingRevisionWeekly,
      0,
      1000,
      4,
      "Weekly revisions",
      issues
    ),
    revisionMonthly: clampSettingNumber(
      els.settingRevisionMonthly,
      0,
      1000,
      12,
      "Monthly revisions",
      issues
    ),
    revisionYearly: clampSettingNumber(
      els.settingRevisionYearly,
      0,
      1000,
      100,
      "Yearly revisions",
      issues
    ),
    defaultSort: els.settingSort?.value ?? "name",
    defaultRepository: state.settingsDraftRepository ?? null,
    recentRepositoryLimit: clampSettingNumber(
      els.settingRecentRepositoryLimit,
      1,
      20,
      8,
      "Recent repository limit",
      issues
    ),
    desktopShortcutPrompted: Boolean(state.settings.desktopShortcutPrompted),
    disabledFeatures: [...state.settingsDraftFeatures],
    ...normalizeColorSettings({
      colorIcons: state.settings.colorIcons,
      colorRules: state.settings.colorRules,
      colorOverrides: state.settings.colorOverrides,
    }),
    // Server-managed fields are sent back exactly as they were received so a
    // save cannot erase the saved repository list.
    recentRepositories: Array.isArray(state.settings.recentRepositories)
      ? [...state.settings.recentRepositories]
      : [],
    lastRepository: state.settings.lastRepository ?? null,
  };

  return { settings, issues };
}

function syncAccentAreaFields(value: unknown): void {
  const selected = new Set(normalizeAccentAreas(value));
  for (const input of document.querySelectorAll<HTMLInputElement>(
    "[data-accent-area]"
  )) {
    input.checked = selected.has(input.dataset.accentArea ?? "");
  }
}

function syncSettingsFields(values: Settings = state.settings): void {
  for (const [key, id] of Object.entries(SETTING_ELEMENT_IDS)) {
    const element = $<HTMLInputElement | HTMLSelectElement>(id);
    if (!element) continue;
    const value = (values as unknown as Record<string, unknown>)[key];
    if (element instanceof HTMLInputElement && element.type === "checkbox") {
      element.checked = Boolean(value);
      continue;
    }
    element.value = value === null || value === undefined ? "" : String(value);
  }
  syncAutosaveDelayFields(values.autosaveIdleSecs);
  syncAccentAreaFields(values.accentAreas);
  if (els.settingLayoutMenuTitlebar) {
    els.settingLayoutMenuTitlebar.checked = values.layoutMenuTitlebar !== false;
  }
  if (els.settingLayoutStatusbar) {
    els.settingLayoutStatusbar.checked = Boolean(values.layoutStatusbar);
  }
  if (els.settingLayoutFileActions) {
    els.settingLayoutFileActions.checked = Boolean(values.layoutFileActions);
  }
  if (els.settingDefaultRepository) {
    els.settingDefaultRepository.value = state.settingsDraftRepository ?? "";
  }
}

/* ------------------------------------------------------------------ */
/* Features UI                                                         */
/* ------------------------------------------------------------------ */

function makeFeatureSwitch(id: string, label: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "switch";
  button.setAttribute("role", "switch");
  button.setAttribute("aria-checked", "true");
  button.setAttribute("aria-label", label);
  button.dataset.featureToggle = id;
  return button;
}

function featureControlRow(control: FeatureControl): HTMLElement {
  const row = document.createElement("div");
  row.className = "feature-control";
  const copy = document.createElement("div");
  copy.className = "feature-control-copy";
  const label = document.createElement("div");
  label.className = "feature-control-label";
  label.textContent = control.label;
  const description = document.createElement("p");
  description.className = "feature-control-description";
  description.textContent = control.description;
  copy.append(label, description);
  row.append(makeFeatureSwitch(control.id, `Toggle ${control.label}`), copy);
  return row;
}

function renderFeatures(): void {
  if (!els.settingsFeatures) return;
  els.settingsFeatures.textContent = "";
  for (const category of FEATURE_CATEGORY_ORDER) {
    const categoryElement = document.createElement("div");
    categoryElement.className = "feature-category";
    const heading = document.createElement("h4");
    heading.textContent = category;
    categoryElement.append(heading);

    const groups = FEATURE_GROUPS.filter(
      (group) => FEATURE_CATEGORIES[group.id] === category
    );
    for (const group of groups) {
      const wrapper = document.createElement("div");
      wrapper.className = "feature-group";
      wrapper.dataset.featureGroup = group.id;
      wrapper.dataset.featureSearch = [
        group.id,
        group.label,
        group.description,
        ...group.controls.flatMap((control) => [
          control.id,
          control.label,
          control.description,
        ]),
      ]
        .join(" ")
        .toLowerCase();

      const head = document.createElement("div");
      head.className = "feature-group-head";
      head.append(makeFeatureSwitch(group.id, `Toggle ${group.label}`));

      const copy = document.createElement("div");
      copy.className = "feature-group-copy";
      const label = document.createElement("div");
      label.className = "feature-group-label";
      label.textContent = group.label;
      const description = document.createElement("p");
      description.className = "feature-group-description";
      description.textContent = group.description;
      copy.append(label, description);

      const expand = document.createElement("button");
      expand.type = "button";
      expand.className = "feature-expand";
      expand.textContent = "Advanced";
      expand.dataset.featureExpand = group.id;
      const controlsId = `feature-controls-${group.id}`;
      expand.setAttribute("aria-controls", controlsId);
      expand.setAttribute(
        "aria-label",
        `Advanced controls for ${group.label}`
      );
      expand.setAttribute(
        "aria-expanded",
        state.expandedFeatureGroups.has(group.id) ? "true" : "false"
      );
      head.append(copy, expand);

      const controls = document.createElement("div");
      controls.className = "feature-controls";
      controls.id = controlsId;
      controls.hidden = !state.expandedFeatureGroups.has(group.id);
      for (const control of group.controls) {
        controls.append(featureControlRow(control));
      }

      wrapper.append(head, controls);
      categoryElement.append(wrapper);
    }
    els.settingsFeatures.append(categoryElement);
  }
  syncFeatureSwitches();
}

function renderUpdateAutoCheckSwitch(): void {
  if (!els.settingsUpdateAutocheck) return;
  const control = controlsForGroup("updates").find(
    (item) => item.id === "updates.autoCheck"
  );
  if (!control) return;
  els.settingsUpdateAutocheck.textContent = "";
  const label = document.createElement("span");
  label.className = "settings-label";
  label.textContent = control.label;
  const row = document.createElement("div");
  row.className = "feature-inline-switch";
  const copy = document.createElement("div");
  copy.className = "feature-control-copy";
  const description = document.createElement("p");
  description.className = "feature-control-description";
  description.textContent = control.description;
  copy.append(description);
  row.append(makeFeatureSwitch(control.id, `Toggle ${control.label}`), copy);
  els.settingsUpdateAutocheck.append(label, row);
  syncFeatureSwitches();
}

/** Update every rendered switch from the draft feature list. */
function syncFeatureSwitches(): void {
  const draft = state.settingsDraftFeatures;
  for (const button of document.querySelectorAll<HTMLButtonElement>(
    "[data-feature-toggle]"
  )) {
    const id = button.dataset.featureToggle;
    if (!id) continue;
    const group = groupOf(id);
    const isGroup = group === id;
    const groupOff = !isGroup && group ? draft.has(group) : false;
    const checked = !draft.has(id) && !groupOff;
    button.setAttribute("aria-checked", String(checked));
    button.disabled = groupOff;
  }
  for (const row of document.querySelectorAll<HTMLElement>(
    "[data-feature-group]"
  )) {
    const groupId = row.dataset.featureGroup;
    row.classList.toggle("feature-group-off", draft.has(groupId ?? ""));
  }
}

function setFeatureEnabled(id: string, enabled: boolean): void {
  const group = groupOf(id);
  if (!group) return;
  if (enabled) state.settingsDraftFeatures.delete(id);
  else state.settingsDraftFeatures.add(id);
  state.settings.disabledFeatures = [...state.settingsDraftFeatures];
  state.settingsDirty = true;
  state.settingsRevision += 1;
  applyFeatureVisibility();
  syncFeatureSwitches();
  saveSettingsNow();
}

/* ------------------------------------------------------------------ */
/* Settings panels, search, and auto-save                              */
/* ------------------------------------------------------------------ */

function settingsNavButtons(): HTMLElement[] {
  return [
    ...(els.settingsDialog?.querySelectorAll<HTMLElement>(
      "[data-settings-category]"
    ) ?? []),
  ];
}

function settingsPanels(): HTMLElement[] {
  return [
    ...(els.settingsDialog?.querySelectorAll<HTMLElement>(
      "[data-settings-panel]"
    ) ?? []),
  ];
}

function activateSettingsSection(sectionId: string): void {
  const panels = settingsPanels();
  const target = panels.find((panel) => panel.dataset.settingsPanel === sectionId);
  if (!target) return;
  state.settingsSection = sectionId;
  const buttons = settingsNavButtons();
  for (const button of buttons) {
    const active = button.dataset.settingsCategory === sectionId;
    button.setAttribute("aria-selected", active ? "true" : "false");
    button.tabIndex = active ? 0 : -1;
  }
  updateSettingsPanelVisibility();
}

function updateSettingsPanelVisibility(): void {
  for (const panel of settingsPanels()) {
    const active = panel.dataset.settingsPanel === state.settingsSection;
    panel.hidden = !active || panel.dataset.searchVisible === "false";
  }
}

function settingFieldSearchText(field: HTMLElement): string {
  const input = field.querySelector<HTMLInputElement | HTMLSelectElement>(
    "input, select, textarea"
  );
  const key = SETTING_KEYS_BY_ELEMENT_ID[input?.id ?? ""] ?? "";
  return [
    field.dataset.settingsLabel ?? "",
    field.dataset.settingsHelp ?? "",
    input?.id ?? "",
    key,
    field.textContent ?? "",
  ]
    .join(" ")
    .toLowerCase();
}

function filterFeatureGroupsInSettings(
  query: string,
  categoryMatch: boolean
): number {
  let visible = 0;
  for (const category of els.settingsFeatures?.querySelectorAll<HTMLElement>(
    ".feature-category"
  ) ?? []) {
    let categoryVisible = 0;
    for (const group of category.querySelectorAll<HTMLElement>(
      "[data-feature-group]"
    )) {
      const match =
        !query || categoryMatch || (group.dataset.featureSearch ?? "").includes(query);
      group.hidden = !match;
      if (match) categoryVisible += 1;
    }
    category.hidden = Boolean(query) && categoryVisible === 0;
    visible += categoryVisible;
  }
  return visible;
}

function applySettingsSearch(): void {
  if (!els.settingsDialog) return;
  const query = state.settingsQuery.trim().toLowerCase();
  const navButtons = settingsNavButtons();
  const panels = settingsPanels();
  let anyVisible = false;
  let firstVisible: HTMLElement | null = null;
  const currentPanel = panels.find(
    (panel) => panel.dataset.settingsPanel === state.settingsSection
  );
  const currentNav = navButtons.find(
    (button) => button.dataset.settingsCategory === state.settingsSection
  );

  for (const panel of panels) {
    const nav = navButtons.find(
      (button) => button.dataset.settingsCategory === panel.dataset.settingsPanel
    );
    const categoryMatch = Boolean(
      query && (nav?.textContent ?? "").toLowerCase().includes(query)
    );
    let visibleFields = 0;
    for (const field of panel.querySelectorAll<HTMLElement>(".settings-field")) {
      if (field.closest(".feature-off")) {
        // The feature itself hides this field; leave its own search state
        // untouched so it can show again when the feature is restored.
        field.hidden = false;
        continue;
      }
      const match =
        !query || categoryMatch || settingFieldSearchText(field).includes(query);
      field.hidden = !match;
      if (match) visibleFields += 1;
    }
    if (panel.dataset.settingsPanel === "features") {
      visibleFields += filterFeatureGroupsInSettings(query, categoryMatch);
    }
    const panelVisible = !query || categoryMatch || visibleFields > 0;
    panel.dataset.searchVisible = panelVisible ? "true" : "false";
    if (nav) nav.hidden = !panelVisible;
    if (panelVisible && !panel.classList.contains("feature-off")) {
      anyVisible = true;
      if (!firstVisible && panel === currentPanel) firstVisible = panel;
      if (!firstVisible) firstVisible = panel;
    }
  }

  if (!query) {
    for (const panel of panels) panel.dataset.searchVisible = "true";
    for (const nav of navButtons) nav.hidden = false;
  }

  if (els.settingsNoMatch) els.settingsNoMatch.hidden = !query || anyVisible;

  const currentVisible =
    currentPanel?.dataset.searchVisible !== "false" &&
    currentNav &&
    !currentNav.hidden &&
    !currentPanel?.classList.contains("feature-off");
  if (!currentVisible && firstVisible) {
    activateSettingsSection(firstVisible.dataset.settingsPanel ?? "");
  } else {
    updateSettingsPanelVisibility();
  }
}

function refreshSettingsDynamic(): void {
  if (els.settingsSearchInfo) {
    if (!state.repository) {
      els.settingsSearchInfo.textContent =
        "Open a repository to see index information and rebuild the index.";
    } else if (state.searchIndexMessage) {
      els.settingsSearchInfo.textContent = state.searchIndexMessage;
    } else {
      els.settingsSearchInfo.textContent = `Search index available for ${state.repository.name}.`;
    }
  }
  if (els.settingsSearchFeatureState) {
    const on = featureOn("search") && featureOn("search.toolbar");
    els.settingsSearchFeatureState.textContent = on
      ? "Search is enabled. Turn it off under Features to hide the toolbar and shortcut."
      : "Search is turned off. It can be restored under Features.";
  }
  const configured = updateSourceConfigured();
  if (els.settingUpdateSource) {
    els.settingUpdateSource.textContent = updateSourceLabel();
  }
  if (els.settingUpdateStatus) {
    els.settingUpdateStatus.textContent = configured
      ? state.updateInfo.status || "No update check has run yet."
      : updateInactiveStatus();
  }
  if (els.settingUpdateVersions) {
    const current = state.version || state.updateInfo.currentVersion;
    const latest = state.updateInfo.latestVersion;
    els.settingUpdateVersions.textContent = [
      current ? `Current v${String(current).replace(/^v/i, "")}` : "",
      latest ? `Latest v${String(latest).replace(/^v/i, "")}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }
  if (els.settingUpdateLastChecked) {
    els.settingUpdateLastChecked.textContent = state.updateInfo.lastChecked
      ? `Last checked ${new Date(state.updateInfo.lastChecked).toLocaleString()}.`
      : "No check recorded yet.";
  }
  if (els.settingUpdateCheck) {
    els.settingUpdateCheck.disabled = !configured || state.updateInfo.checking;
  }
  if (els.settingsAboutVersion) {
    els.settingsAboutVersion.textContent = state.version
      ? `Plainfold v${state.version}`
      : "Plainfold";
  }
  if (els.settingsAboutSource) {
    els.settingsAboutSource.textContent = updateSourceLabel();
  }
  if (els.settingsAboutGithub) {
    els.settingsAboutGithub.textContent = configured
      ? `github.com/${UPDATE_OWNER}/${UPDATE_REPO}`
      : "Repository link not configured.";
  }
  if (els.repoLink) {
    els.repoLink.textContent = configured
      ? `github.com/${UPDATE_OWNER}/${UPDATE_REPO}`
      : "GitHub — coming soon";
    els.repoLink.title = configured
      ? `github.com/${UPDATE_OWNER}/${UPDATE_REPO}`
      : "The GitHub repository link is not configured yet.";
  }
  if (els.appVersion) {
    els.appVersion.textContent = state.version ? `Version ${state.version}` : "";
  }
  renderSettingsRepositories();
  renderColorSettings($("settings-colors"));
  syncFeatureSwitches();
}

function openSettings(): void {
  state.settingsDraftRepository = state.settings.defaultRepository ?? null;
  state.settingsDraftFeatures = new Set(
    Array.isArray(state.settings.disabledFeatures)
      ? state.settings.disabledFeatures
      : []
  );
  state.settingsDirty = false;
  state.settingsSaveFailed = false;
  state.settingsQuery = "";
  if (els.settingsSearch) els.settingsSearch.value = "";
  syncSettingsFields();
  showSettingsError("");
  if (els.settingsSaved) els.settingsSaved.hidden = true;
  renderFeatures();
  renderUpdateAutoCheckSwitch();
  refreshSettingsDynamic();
  applySettingsSearch();
  const usablePanels = settingsPanels().filter(
    (panel) => !panel.classList.contains("feature-off")
  );
  const preferred = usablePanels.some(
    (panel) => panel.dataset.settingsPanel === state.settingsSection
  )
    ? state.settingsSection
    : usablePanels[0]?.dataset.settingsPanel ?? "appearance";
  activateSettingsSection(preferred);
  els.settingsDialog.showModal();
}

function scheduleSettingsSave(): void {
  clearTimeout(state.settingsSaveTimer ?? undefined);
  state.settingsSaveTimer = setTimeout(() => {
    state.settingsSaveTimer = null;
    saveSettingsNow();
  }, 500);
}

function flushSettingsSave(): Promise<boolean> {
  clearTimeout(state.settingsSaveTimer ?? undefined);
  state.settingsSaveTimer = null;

  const finish = async (): Promise<boolean> => {
    // A change made while the previous request was in flight leaves
    // settingsDirty true. Keep saving until the form and disk agree so closing
    // the dialog cannot drop the newest edit.
    for (let attempt = 0; attempt < 8; attempt += 1) {
      clearTimeout(state.settingsSaveTimer ?? undefined);
      state.settingsSaveTimer = null;
      if (!state.settingsDirty) break;
      const saved = await saveSettingsNow();
      if (!saved) return false;
    }
    await state.settingsSaveChain;
    if (state.settingsDirty) {
      showSettingsError(
        "Settings are still changing and could not be saved yet. Please close again."
      );
      return false;
    }
    return !state.settingsSaveFailed;
  };

  return finish();
}

/**
 * Auto-save the complete settings object. Requests are serialized so rapid
 * changes cannot race; each request reads the current fields when it runs.
 */
function saveSettingsNow(): Promise<boolean> {
  clearTimeout(state.settingsSaveTimer ?? undefined);
  state.settingsSaveTimer = null;
  if (!state.settingsDirty) return Promise.resolve(true);

  const run = async (): Promise<boolean> => {
    const { settings, issues } = buildSettingsFromForm();
    const builtRevision = state.settingsRevision;
    state.settingsDirty = false;
    try {
      const saved = await api.saveSettings(settings);
      const merged = mergeSettingsResponse(settings, saved);
      const pending = state.settingsRevision !== builtRevision;
      const pendingDraft = pending ? new Set(state.settingsDraftFeatures) : null;
      state.savedSettings = merged;
      state.settingsDraftFeatures = new Set(
        Array.isArray(merged.disabledFeatures) ? merged.disabledFeatures : []
      );
      applySettings(merged);
      if (!pending) {
        state.settingsDraftRepository = merged.defaultRepository ?? null;
        syncSettingsFields(merged);
      }
      if (pending) {
        // Changes made while the request was in flight have not been saved.
        state.settingsDirty = true;
        if (pendingDraft) {
          state.settingsDraftFeatures = pendingDraft;
          state.settings.disabledFeatures = [...pendingDraft];
          applyFeatureVisibility();
          syncFeatureSwitches();
        }
      }
      state.settingsSaveFailed = false;
      showSettingsError(issues.join(" "));
      showSavedIndicator();
      await loadTree();
      refreshSettingsDynamic();
      if (pending) scheduleSettingsSave();
      else setStatus("Settings saved.");
      return true;
    } catch (error) {
      state.settingsDirty = true;
      state.settingsSaveFailed = true;
      showSettingsError(errText(error));
      return false;
    }
  };

  const task = state.settingsSaveChain.then(run, run);
  state.settingsSaveChain = task.catch(() => false);
  return task;
}

async function closeSettings(): Promise<void> {
  if (state.settingsClosing) return;
  state.settingsClosing = true;
  try {
    const ok = await flushSettingsSave();
    if (!ok) return;
    els.settingsDialog.close();
  } finally {
    state.settingsClosing = false;
  }
}

function useDesktopMenuLayout(): void {
  if (els.settingLayoutMenuTitlebar) els.settingLayoutMenuTitlebar.checked = true;
  if (els.settingLayoutStatusbar) els.settingLayoutStatusbar.checked = false;
  if (els.settingLayoutFileActions) els.settingLayoutFileActions.checked = false;
  state.settingsDirty = true;
  state.settingsRevision += 1;
  saveSettingsNow();
}

function resetSettingsSection(sectionId: string): void {
  const section = SETTINGS_SECTIONS[sectionId];
  if (!section) return;
  for (const key of section.fields) {
    const element = settingsElement(key);
    if (!element) continue;
    const value = DEFAULT_SETTINGS[key];
    if (element.type === "checkbox") {
      element.checked = Boolean(value);
      continue;
    }
    element.value = value === null || value === undefined ? "" : String(value);
  }
  if (sectionId === "editor") {
    syncAutosaveDelayFields(DEFAULT_SETTINGS.autosaveIdleSecs);
  }
  if (sectionId === "appearance") {
    syncAccentAreaFields(DEFAULT_SETTINGS.accentAreas);
    if (els.settingLayoutMenuTitlebar) {
      els.settingLayoutMenuTitlebar.checked = DEFAULT_SETTINGS.layoutMenuTitlebar;
    }
    if (els.settingLayoutStatusbar) {
      els.settingLayoutStatusbar.checked = DEFAULT_SETTINGS.layoutStatusbar;
    }
    if (els.settingLayoutFileActions) {
      els.settingLayoutFileActions.checked = DEFAULT_SETTINGS.layoutFileActions;
    }
  }
  if (sectionId === "repositories") {
    state.settingsDraftRepository = null;
    if (els.settingDefaultRepository) els.settingDefaultRepository.value = "";
  }
  if (sectionId === "colors") {
    state.settings.colorIcons = DEFAULT_COLOR_SETTINGS.colorIcons;
    state.settings.colorRules = [];
    state.settings.colorOverrides = {};
    applySectionColors();
    renderTree();
  }
  for (const groupId of section.features) {
    state.settingsDraftFeatures.delete(groupId);
    for (const control of controlsForGroup(groupId)) {
      state.settingsDraftFeatures.delete(control.id);
    }
  }
  state.settings.disabledFeatures = [...state.settingsDraftFeatures];
  state.settingsDirty = true;
  state.settingsRevision += 1;
  applyFeatureVisibility();
  syncFeatureSwitches();
  refreshSettingsDynamic();
  saveSettingsNow();
}

async function resetAllSettings(): Promise<void> {
  const confirmed = await confirmDialog(
    "Reset all settings and feature switches to their defaults? Your files, tags, pins, recents, and revisions are kept.",
    { title: "Reset all settings", kind: "warning" }
  );
  if (!confirmed) return;
  state.settingsDraftRepository = null;
  state.settingsDraftFeatures = new Set();
  state.settings.disabledFeatures = [];
  state.settings.desktopShortcutPrompted = DEFAULT_SETTINGS.desktopShortcutPrompted;
  state.settings.colorIcons = DEFAULT_COLOR_SETTINGS.colorIcons;
  state.settings.colorRules = [];
  state.settings.colorOverrides = {};
  syncSettingsFields({
    ...DEFAULT_SETTINGS,
    recentRepositories: state.settings.recentRepositories,
    lastRepository: state.settings.lastRepository,
  });
  if (els.settingDefaultRepository) els.settingDefaultRepository.value = "";
  state.settingsDirty = true;
  state.settingsRevision += 1;
  applyFeatureVisibility();
  renderFeatures();
  renderUpdateAutoCheckSwitch();
  refreshSettingsDynamic();
  applySettingsSearch();
  saveSettingsNow();
}

async function clearRecentRepositories(): Promise<void> {
  if (
    !featureOn("recentRepositories") ||
    !featureOn("recentRepositories.removeAction")
  ) {
    setStatus("Removing saved repositories is turned off.");
    return;
  }
  if (!savedRepositoryEntries().length) {
    setStatus("There are no saved repositories to clear.");
    return;
  }
  const removable = state.recentRepositoryEntries.filter(
    (entry) => !repositoryEntryIsActive(entry, state.repository)
  );
  if (!removable.length) {
    setStatus(
      state.repository
        ? "Only the active repository is saved; there is nothing to clear."
        : "There are no saved repositories to clear."
    );
    return;
  }
  const confirmed = await confirmDialog(
    "Clear saved repositories? Every saved repository except the active one is removed from this list. Files on disk are never deleted.",
    { title: "Clear recent repositories", kind: "warning" }
  );
  if (!confirmed) return;
  await repositories.clearRecent();
}

async function rebuildSearchIndex(): Promise<void> {
  if (!state.repository) {
    setStatus("Open a repository first.");
    refreshSettingsDynamic();
    return;
  }
  const buttons = [els.maintenanceRescan, els.searchRescan].filter(
    (button): button is HTMLButtonElement => Boolean(button)
  );
  for (const button of buttons) button.disabled = true;
  setStatus("Rebuilding the search index…");
  if (els.settingsSearchInfo) {
    els.settingsSearchInfo.textContent = "Rebuilding the search index…";
  }
  try {
    const indexed = await api.rescan();
    await loadTree();
    await refreshOrganization();
    const count = Number(indexed);
    const text = Number.isFinite(count)
      ? `Search index rebuilt: ${formatCount(count)} file${count === 1 ? "" : "s"} indexed.`
      : "Search index rebuilt.";
    state.searchIndexMessage = text;
    setStatus(text);
  } catch (error) {
    state.searchIndexMessage = errText(error);
    setStatus(errText(error));
  } finally {
    refreshSettingsDynamic();
    updateControls();
  }
}

/** Result shape returned by the updater module's check functions. */
type UpdateCheckResult = Awaited<ReturnType<typeof checkForUpdate>>;

/** Show the notify-only banner. The banner mirrors state.updateInfo. */
function showUpdateBanner(result: UpdateCheckResult): void {
  if (!els.updateBanner) return;
  if (
    !result?.configured ||
    !result.updateAvailable ||
    !result.latestVersion ||
    !featureOn("updates") ||
    !featureOn("updates.banner") ||
    isUpdateDismissed(result.latestVersion)
  ) {
    hideUpdateBanner();
    return;
  }
  els.updateBannerText.textContent = `Plainfold ${result.latestVersion} is available.`;
  if (els.updateBannerNotes) {
    els.updateBannerNotes.disabled = !isAllowedReleaseUrl(result.releaseUrl);
  }
  els.updateBanner.hidden = false;
}

function hideUpdateBanner(): void {
  if (els.updateBanner) els.updateBanner.hidden = true;
}

/** Plain-language status for Settings > Updates. */
function updateStatusFor(result: UpdateCheckResult): string {
  if (!result.configured) return updateInactiveStatus();
  if (result.error) return result.error;
  if (result.updateAvailable && result.latestVersion) {
    return `Plainfold ${result.latestVersion} is available.`;
  }
  if (result.latestVersion) return "Plainfold is up to date.";
  return "No published release is available.";
}

function applyUpdateResult(result: UpdateCheckResult): void {
  state.updateInfo = {
    currentVersion: result.currentVersion || state.version,
    latestVersion: result.latestVersion ?? null,
    lastChecked: result.checkedAt ?? Date.now(),
    checking: false,
    releaseUrl: result.releaseUrl ?? null,
    status: updateStatusFor(result),
  };
  if (result.updateAvailable) showUpdateBanner(result);
  else if (!result.error) hideUpdateBanner();
  refreshSettingsDynamic();
}

/**
 * Launch check: guarded by the updates group and auto-check control, cached
 * for 24 hours, and deliberately not awaited so startup is never blocked.
 */
async function runLaunchUpdateCheck(): Promise<void> {
  if (!featureOn("updates")) return;
  if (!featureOn("updates.autoCheck")) {
    state.updateInfo.status = "Automatic update checks are off.";
    refreshSettingsDynamic();
    return;
  }
  if (!updateSourceConfigured()) {
    state.updateInfo.status = updateInactiveStatus();
    refreshSettingsDynamic();
    return;
  }
  try {
    const result = await maybeCheckForUpdate({ currentVersion: state.version });
    if (result) {
      applyUpdateResult(result);
    } else if (state.updateInfo.lastChecked) {
      // The 24-hour cache skipped the request; keep the timestamp readable.
      state.updateInfo.status = "A check already ran in the last 24 hours.";
      refreshSettingsDynamic();
    }
  } catch (error) {
    state.updateInfo = {
      ...state.updateInfo,
      checking: false,
      lastChecked: Date.now(),
      status: errText(error),
    };
    refreshSettingsDynamic();
  }
}

async function checkUpdatesNow(): Promise<void> {
  // Manual checks stay available when only automatic checks are off.
  if (!featureOn("updates") || !featureOn("updates.settingsSection")) return;
  if (!updateSourceConfigured()) {
    state.updateInfo.status = updateInactiveStatus();
    refreshSettingsDynamic();
    return;
  }
  if (state.updateInfo.checking) return;
  state.updateInfo.checking = true;
  state.updateInfo.status = "Checking for updates…";
  if (els.settingUpdateCheck) els.settingUpdateCheck.disabled = true;
  refreshSettingsDynamic();
  try {
    const result = await checkForUpdate({ currentVersion: state.version });
    // checkedAt is nullable, but the helper ignores non-positive values.
    if (result.configured) recordUpdateCheck(result.checkedAt as number);
    applyUpdateResult(result);
  } catch (error) {
    state.updateInfo = {
      ...state.updateInfo,
      checking: false,
      lastChecked: Date.now(),
      status: errText(error),
    };
  } finally {
    state.updateInfo.checking = false;
    refreshSettingsDynamic();
  }
}

async function offerDesktopShortcut(): Promise<void> {
  if (
    !featureOn("desktopShortcut") ||
    !featureOn("desktopShortcut.firstRunPrompt")
  ) {
    return;
  }
  let status: DesktopShortcutStatus;
  try {
    status = await api.desktopShortcutStatus();
  } catch {
    return;
  }
  if (!status.supported || status.prompted || status.exists) return;
  const create = await confirmDialog("Create a Plainfold shortcut on the Desktop?", {
    title: "Desktop shortcut",
    kind: "info",
  });
  try {
    await api.resolveDesktopShortcut(create);
    if (create) setStatus("Desktop shortcut created.");
  } catch (error) {
    setNotice(errText(error), "warn");
  }
}

/* ------------------------------------------------------------------ */
/* Events                                                              */
/* ------------------------------------------------------------------ */

function wirePaneResizer(): void {
  let dragging = false;
  const finish = (): void => {
    if (!dragging) return;
    dragging = false;
    document.body.classList.remove("resizing");
    saveSidebarWidth();
  };
  const updateFromPointer = (event: PointerEvent): void => {
    const left = els.layout.getBoundingClientRect().left;
    applySidebarWidth(event.clientX - left);
  };

  els.paneResizer.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    dragging = true;
    els.paneResizer.setPointerCapture(event.pointerId);
    document.body.classList.add("resizing");
    event.preventDefault();
  });
  els.paneResizer.addEventListener("pointermove", (event) => {
    if (dragging) updateFromPointer(event);
  });
  els.paneResizer.addEventListener("pointerup", finish);
  els.paneResizer.addEventListener("pointercancel", finish);
  els.paneResizer.addEventListener("lostpointercapture", finish);
  window.addEventListener("blur", finish);
  els.paneResizer.addEventListener("dblclick", () => {
    applySidebarWidth(SIDEBAR_DEFAULT);
    saveSidebarWidth();
  });
  els.paneResizer.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const delta = event.key === "ArrowLeft" ? -10 : 10;
    applySidebarWidth(state.sidebarWidth + delta);
    saveSidebarWidth();
  });
}

function wireRootDrop(element: HTMLElement): void {
  element.addEventListener("dragover", (event) => {
    if (!(event.target instanceof Element)) return;
    if (
      !state.dragSource?.parent ||
      !featureOn("sortAndOrder") ||
      !featureOn("sortAndOrder.dragMove") ||
      event.target.closest(".tree-row")
    ) {
      return;
    }
    event.preventDefault();
    event.dataTransfer!.dropEffect = "move";
    element.classList.add("drop-root");
  });
  element.addEventListener("dragleave", (event) => {
    if (event.target === element) element.classList.remove("drop-root");
  });
  element.addEventListener("drop", async (event) => {
    if (!(event.target instanceof Element)) return;
    if (event.target.closest(".tree-row")) return;
    if (!featureOn("sortAndOrder") || !featureOn("sortAndOrder.dragMove")) return;
    event.preventDefault();
    const source = state.dragSource;
    element.classList.remove("drop-root");
    els.rootDropZone.hidden = true;
    if (source) await movePath(source.path, "");
  });
}

function wireSettingsDialog(): void {
  const dialog = els.settingsDialog;
  if (!dialog) return;

  dialog.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const toggle = event.target.closest<HTMLButtonElement>("[data-feature-toggle]");
    if (toggle && !toggle.disabled) {
      setFeatureEnabled(
        toggle.dataset.featureToggle!,
        toggle.getAttribute("aria-checked") !== "true"
      );
      return;
    }
    const expand = event.target.closest<HTMLElement>("[data-feature-expand]");
    if (expand) {
      const groupId = expand.dataset.featureExpand!;
      const controls = $(`feature-controls-${groupId}`);
      const open = !state.expandedFeatureGroups.has(groupId);
      if (open) state.expandedFeatureGroups.add(groupId);
      else state.expandedFeatureGroups.delete(groupId);
      if (controls) controls.hidden = !open;
      expand.setAttribute("aria-expanded", String(open));
      return;
    }
    const reset = event.target.closest<HTMLElement>("[data-settings-reset]");
    if (reset) {
      resetSettingsSection(reset.dataset.settingsReset!);
      return;
    }
    const nav = event.target.closest<HTMLElement>("[data-settings-category]");
    if (nav) {
      activateSettingsSection(nav.dataset.settingsCategory!);
    }
  });

  els.settingsSearch.addEventListener("input", () => {
    state.settingsQuery = els.settingsSearch.value;
    applySettingsSearch();
  });
  els.settingsSearch.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && els.settingsSearch.value) {
      event.preventDefault();
      event.stopPropagation();
      els.settingsSearch.value = "";
      state.settingsQuery = "";
      applySettingsSearch();
    }
  });

  dialog.addEventListener("input", (event) => {
    const target = event.target;
    if (
      !(
        target instanceof HTMLInputElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLTextAreaElement
      )
    ) {
      return;
    }
    if (target === els.settingsSearch) return;
    if (!target.matches("input, select, textarea")) return;
    if (target.tagName === "SELECT" || target.type === "checkbox") return;
    state.settingsDirty = true;
    state.settingsRevision += 1;
    scheduleSettingsSave();
  });

  dialog.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target === els.settingsSearch) return;
    if (!target.matches("select, input[type='checkbox']")) return;
    state.settingsDirty = true;
    state.settingsRevision += 1;
    saveSettingsNow();
  });

  // Enter flushes pending text/number edits without closing the dialog.
  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    if (!(event.target instanceof HTMLElement)) return;
    if (!event.target.matches("input:not([type='checkbox']), select")) return;
    event.preventDefault();
    state.settingsDirty = true;
    state.settingsRevision += 1;
    saveSettingsNow();
  });

  // Escape is the native dialog close gesture; flush before letting it close.
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeSettings();
  });

  dialog.addEventListener("close", () => {
    if (state.savedIndicatorTimer) clearTimeout(state.savedIndicatorTimer);
    if (els.settingsSaved) els.settingsSaved.hidden = true;
    if (state.settingsDirty) saveSettingsNow();
  });
}

/** Small context menu that only offers colors for a header or a repository row. */
function openColorContextMenu(
  event: MouseEvent,
  context: ColorMenuContext
): void {
  event.preventDefault();
  event.stopPropagation();
  closeColorMenu();
  els.contextMenu.textContent = "";
  state.menuReturnFocus = document.activeElement;
  appendColorMenu(els.contextMenu, context, { setStatus });
  if (!els.contextMenu.querySelector("button")) return;
  els.contextMenu.hidden = false;
  const rect = els.contextMenu.getBoundingClientRect();
  const left = Math.min(event.clientX, window.innerWidth - rect.width - 8);
  const top = Math.min(event.clientY, window.innerHeight - rect.height - 8);
  els.contextMenu.style.left = `${Math.max(8, left)}px`;
  els.contextMenu.style.top = `${Math.max(8, top)}px`;
  els.contextMenu.querySelector("button")?.focus();
}

function wireEvents(): void {
  wirePaneResizer();
  wireMenus();
  els.emptyOpen.addEventListener("click", () => {
    if (state.repository) createItem(targetFolder(), false, { fromEmpty: true });
    else chooseRepository();
  });
  els.emptySecondary?.addEventListener("click", () => els.emptyOpen.click());
  els.sidebarOpenRepository?.addEventListener("click", chooseRepository);
  els.sidebarAddRepository?.addEventListener("click", chooseRepository);
  els.sidebarMore?.addEventListener("click", openSettings);
  els.sidebarToggle?.addEventListener("click", () => {
    applySidebarCollapsed(!state.sidebarCollapsed);
  });
  for (const control of document.querySelectorAll<HTMLElement>(
    "[data-home-filter]"
  )) {
    control.addEventListener("click", () =>
      setHomeFilter(control.dataset.homeFilter ?? "")
    );
  }

  els.maintenanceRescan?.addEventListener("click", rebuildSearchIndex);
  els.searchRescan?.addEventListener("click", rebuildSearchIndex);
  els.maintenanceClearRecents?.addEventListener("click", clearRecentRepositories);
  els.maintenanceResetAll?.addEventListener("click", resetAllSettings);
  els.settingUpdateCheck?.addEventListener("click", checkUpdatesNow);
  els.settingLayoutPreset?.addEventListener("click", useDesktopMenuLayout);
  els.updateBannerDismiss?.addEventListener("click", () => {
    if (state.updateInfo.latestVersion) {
      dismissUpdate(state.updateInfo.latestVersion);
    }
    hideUpdateBanner();
  });
  els.updateBannerNotes?.addEventListener("click", async () => {
    const url = state.updateInfo.releaseUrl;
    if (!url || !isAllowedReleaseUrl(url)) {
      setStatus("That update link could not be opened.");
      return;
    }
    try {
      await api.openUpdatePage(url);
    } catch (error) {
      setStatus(errText(error));
    }
  });

  for (const control of [els.supportLink, els.settingsAboutSupport]) {
    control?.addEventListener("click", async () => {
      try {
        await api.openSupportPage();
      } catch (error) {
        setStatus(errText(error));
      }
    });
  }

  els.settingsClose.addEventListener("click", closeSettings);
  wireSettingsDialog();
  els.pinnedTitle.addEventListener("click", () => openLimitDialog("pinned"));
  els.recentTitle.addEventListener("click", () => openLimitDialog("recent"));
  const sectionHeaders: [HTMLElement | null, string][] = [
    [els.repositoryLabel, "files"],
    [els.pinnedTitle, "pinned"],
    [els.recentTitle, "recent"],
    [
      document.querySelector<HTMLElement>(
        '.sidebar-nav-item[data-home-filter="all"]'
      ),
      "files",
    ],
    [
      document.querySelector<HTMLElement>(
        '.sidebar-nav-item[data-home-filter="pinned"]'
      ),
      "pinned",
    ],
    [
      document.querySelector<HTMLElement>(
        '.sidebar-nav-item[data-home-filter="recent"]'
      ),
      "recent",
    ],
  ];
  for (const [element, section] of sectionHeaders) {
    element?.addEventListener("contextmenu", (event) =>
      openColorContextMenu(event, { section })
    );
  }
  document
    .getElementById("repositories-section")
    ?.addEventListener("contextmenu", (event) => {
      if (!(event.target instanceof Element)) return;
      if (event.target.closest("button")) return;
      if (!event.target.closest(".section-head")) return;
      openColorContextMenu(event, { section: "repositories" });
    });
  els.limitForm.addEventListener("submit", (event) => {
    event.preventDefault();
    saveLimitFromForm();
  });
  els.limitCancel.addEventListener("click", () => els.limitDialog.close());
  els.chooseDefaultRepository.addEventListener("click", async () => {
    const selected = await openDialog({
      directory: true,
      multiple: false,
      title: "Choose the default repository",
    });
    if (selected) {
      state.settingsDraftRepository = selected;
      els.settingDefaultRepository.value = selected;
      state.settingsDirty = true;
      state.settingsRevision += 1;
      saveSettingsNow();
    }
  });
  els.useCurrentRepository.addEventListener("click", () => {
    if (!state.repository) {
      setStatus("No repository is open.");
      return;
    }
    state.settingsDraftRepository = state.repository.path;
    els.settingDefaultRepository.value = state.repository.path;
    state.settingsDirty = true;
    state.settingsRevision += 1;
    saveSettingsNow();
  });
  els.clearDefaultRepository.addEventListener("click", () => {
    state.settingsDraftRepository = null;
    els.settingDefaultRepository.value = "";
    state.settingsDirty = true;
    state.settingsRevision += 1;
    saveSettingsNow();
  });

  els.promptCancel.addEventListener("click", () => els.promptDialog.close("cancel"));
  els.tagsCancel.addEventListener("click", () => els.tagsDialog.close("cancel"));

  els.sortAlpha.addEventListener("click", () => sortAlphabetically(targetFolder()));
  els.newFile.addEventListener("click", () => createItem(targetFolder(), false));
  els.newFolder.addEventListener("click", () => createItem(targetFolder(), true));
  els.wrapToggle.addEventListener("click", toggleWrap);
  els.editor.addEventListener("wheel", handleEditorWheel, {
    passive: false,
    capture: true,
  });
  els.saveButton.addEventListener("click", () => {
    saveCurrent();
  });
  els.closeFile.addEventListener("click", () => {
    closeCurrentFile();
  });
  els.fileNameClose.addEventListener("click", () => {
    closeCurrentFile();
  });
  els.noticeClose.addEventListener("click", dismissNotice);

  els.tree.addEventListener("contextmenu", (event) => {
    if (event.target === els.tree) {
      event.preventDefault();
      showContextMenu(event.clientX, event.clientY, null);
    }
  });
  els.sidebar.addEventListener("contextmenu", (event) => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    showContextMenu(event.clientX, event.clientY, null);
  });
  els.tree.addEventListener("keydown", handleTreeKeydown);
  els.editorPane.addEventListener("contextmenu", (event) => {
    if (!state.currentFile) return;
    event.preventDefault();
    showFileContextMenu(event.clientX, event.clientY);
  });
  els.treeFilter.addEventListener("input", () => {
    if (!featureOn("treeFilter") || !featureOn("treeFilter.input")) return;
    state.fileFilter = els.treeFilter.value.trim();
    state.filterCollapsed.clear();
    renderTree();
    updateControls();
  });
  els.treeFilter.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      els.treeFilter.value = "";
      state.fileFilter = "";
      state.filterCollapsed.clear();
      renderTree();
      updateControls();
    }
  });
  wireRootDrop(els.tree);
  wireRootDrop(els.rootDropZone);
  wireRootDrop(els.treeEmpty);

  els.search.addEventListener("input", () => {
    if (!featureOn("search") || !featureOn("search.toolbar")) return;
    clearTimeout(state.searchTimer ?? undefined);
    const query = els.search.value.trim();
    if (!query) {
      state.searchSequence += 1;
      hideResults();
      return;
    }
    state.searchTimer = setTimeout(runSearch, 220);
  });
  els.search.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      els.search.value = "";
      hideResults();
      state.editor?.focus();
    } else if (event.key === "Enter") {
      clearTimeout(state.searchTimer ?? undefined);
      runSearch();
    } else if (event.key === "ArrowDown" && !els.searchResults.hidden) {
      const first = els.resultsList.querySelector<HTMLButtonElement>("button");
      if (first) {
        event.preventDefault();
        first.focus();
      }
    }
  });
  els.closeResults.addEventListener("click", hideResults);
  const searchShell = els.search.closest(".sidebar-search");
  window.addEventListener("pointerdown", (event) => {
    if (!(event.target instanceof Node)) return;
    if (els.searchResults.hidden) return;
    if (searchShell?.contains(event.target)) return;
    if (els.searchResults.contains(event.target)) return;
    hideResults();
  });
  els.resultsList.addEventListener("keydown", (event) => {
    const buttons = [
      ...els.resultsList.querySelectorAll<HTMLButtonElement>("button"),
    ];
    const active = document.activeElement;
    const index = active instanceof HTMLButtonElement ? buttons.indexOf(active) : -1;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      buttons[Math.min(buttons.length - 1, index + 1)]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (index <= 0) focusSearch();
      else buttons[index - 1].focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      hideResults();
      focusSearch();
    }
  });

  window.addEventListener("click", (event) => {
    if (!(event.target instanceof Node)) return;
    if (!els.contextMenu.hidden && !els.contextMenu.contains(event.target)) {
      hideContextMenu();
    }
  });
  window.addEventListener("keydown", (event) => {
    if (event.defaultPrevented) return;
    if (!els.contextMenu.hidden) {
      const items = [
        ...els.contextMenu.querySelectorAll<HTMLButtonElement>(
          "button:not(:disabled)"
        ),
      ];
      const active = document.activeElement;
      const index =
        active instanceof HTMLButtonElement ? items.indexOf(active) : -1;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        items[Math.min(items.length - 1, index + 1)]?.focus();
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        items[Math.max(0, index - 1)]?.focus();
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        hideContextMenu();
        return;
      }
    }
    if (event.altKey && !event.ctrlKey && !event.metaKey) {
      const key = event.key.toLowerCase();
      if (key === "a") {
        event.preventDefault();
        openAppMenu(appMenuRoots()[0], { focusFirst: true });
        return;
      }
      if (key === "e") {
        event.preventDefault();
        openAppMenu(appMenuRoots()[1], { focusFirst: true });
        return;
      }
    }
    if (
      (event.ctrlKey || event.metaKey) &&
      event.shiftKey &&
      event.key.toLowerCase() === "f"
    ) {
      event.preventDefault();
      if (featureOn("search") && featureOn("search.shortcut")) focusSearch();
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
      event.preventDefault();
      if (state.editor?.hasFocus()) state.editor.find();
      else if (featureOn("search") && featureOn("search.shortcut")) focusSearch();
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "h") {
      if (state.currentFile) {
        event.preventDefault();
        state.editor?.replace();
      }
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "o") {
      event.preventDefault();
      chooseRepository();
    } else if ((event.ctrlKey || event.metaKey) && event.key === ",") {
      event.preventDefault();
      openSettings();
    } else if (event.key === "Escape") {
      hideContextMenu();
      if (!els.searchResults.hidden) hideResults();
      else dismissNotice();
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      if (state.currentFile) {
        event.preventDefault();
        saveCurrent();
      }
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "w") {
      // The window is closed from the title bar, so this only closes the file.
      if (state.currentFile) {
        event.preventDefault();
        closeCurrentFile();
      }
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      // The editor handles its own history first and only lets this run once
      // that history is empty, so repository steps are undone from anywhere.
      const typing =
        els.settingsDialog?.open ||
        els.limitDialog?.open ||
        els.treeFilter === document.activeElement ||
        els.search === document.activeElement ||
        els.promptInput === document.activeElement ||
        els.tagsInput === document.activeElement;
      if (typing) return;
      event.preventDefault();
      if (!featureOn("repositoryUndo") || !featureOn("repositoryUndo.shortcuts")) {
        return;
      }
      if (event.shiftKey) redo();
      else undo();
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
      const typing =
        els.settingsDialog?.open ||
        els.limitDialog?.open ||
        els.treeFilter === document.activeElement ||
        els.search === document.activeElement ||
        els.promptInput === document.activeElement ||
        els.tagsInput === document.activeElement;
      if (typing) return;
      event.preventDefault();
      if (!featureOn("repositoryUndo") || !featureOn("repositoryUndo.shortcuts")) {
        return;
      }
      redo();
    }
  });
  window.addEventListener("resize", hideContextMenu);
  els.tree.addEventListener("scroll", hideContextMenu, true);

  const appWindow = getCurrentWindow();
  els.windowMinimize?.addEventListener("click", () => {
    appWindow.minimize().catch(() => {});
  });
  els.windowMaximize?.addEventListener("click", () => {
    appWindow.toggleMaximize().catch(() => {});
  });
  els.windowClose?.addEventListener("click", () => {
    appWindow.close().catch(() => {});
  });
  const syncMaximized = async (): Promise<void> => {
    try {
      const maximized = await appWindow.isMaximized();
      document.body.classList.toggle("maximized", maximized);
      if (els.windowMaximize) {
        els.windowMaximize.title = maximized ? "Restore" : "Maximize";
        els.windowMaximize.setAttribute("aria-label", maximized ? "Restore" : "Maximize");
        els.windowMaximize.classList.toggle("is-maximized", maximized);
      }
    } catch {
      /* window may be closing */
    }
  };
  appWindow.onResized(() => {
    syncMaximized();
  }).catch(() => {});
  syncMaximized();

  // The window has no native frame, so the edges are dragged by hand.
  for (const direction of [
    "North",
    "South",
    "East",
    "West",
    "NorthEast",
    "NorthWest",
    "SouthEast",
    "SouthWest",
  ] as const) {
    const handle = document.createElement("div");
    handle.className = "resize-handle";
    handle.dataset.resize = direction;
    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      appWindow.startResizeDragging(direction).catch(() => {});
    });
    document.body.append(handle);
  }

  appWindow
    .onCloseRequested(async (event) => {
      if (!(await resolvePendingChanges())) {
        event.preventDefault();
        return;
      }
      try {
        await appWindow.destroy();
      } catch {
        event.preventDefault();
      }
    })
    .catch(() => {});

  listen("repository-changed", async (event) => {
    if (!state.repository) return;
    if (!featureOn("watcher")) return;
    const paths = watcherPaths(event.payload);
    await loadTree();
    await refreshOrganization();
    if (state.moving || !state.currentFile) return;
    const current = state.currentFile.path;
    const affected = paths.some(
      (path) => path === current || current.startsWith(`${path}/`)
    );
    if (!affected) return;

    // Watchers report metadata touches (sync clients, backup tools, editors
    // that rewrite on read) as changes. Compare the text on disk before
    // saying anything, so only a real edit counts.
    const onDisk = await readDiskText(current);
    if (!contentChangedSince(onDisk, state.diskContent)) {
      // Nothing actually changed. Unsaved edits are no longer at risk of
      // being overwritten, so autosave can resume.
      if (state.dirty && state.autosavePaused) {
        state.autosavePaused = false;
        scheduleAutosave();
      }
      return;
    }

    const showNotice = featureOn("watcher.notice");
    const autoReload = featureOn("watcher.autoReload");
    if (state.dirty) {
      // Pausing again is idempotent; only warn when the message is not
      // already on screen, so a dismissed warning stays dismissed.
      state.autosavePaused = true;
      clearAutosave();
      const warning =
        "This file changed on disk. Your unsaved edits are kept; save when ready.";
      if (showNotice && (els.notice.hidden || els.noticeText.textContent !== warning)) {
        setNotice(warning, "warn");
      }
    } else if (autoReload) {
      await reloadCurrent(true);
      if (showNotice) {
        setNotice("This file changed on disk and was reloaded.", "info");
      }
    } else if (showNotice) {
      // Auto-reload and the notice are independent controls: no file is
      // changing on screen here, but the user still needs to know it is stale.
      setNotice(
        "This file changed on disk. Automatic reload is turned off, so the open copy was kept.",
        "info"
      );
    }
  }).catch(() => {});
}

/** Narrow a Tauri watcher payload to its path list; malformed data means none. */
function watcherPaths(payload: unknown): string[] {
  if (!payload || typeof payload !== "object" || !("paths" in payload)) return [];
  const paths = (payload as { paths?: unknown }).paths;
  if (!Array.isArray(paths)) return [];
  return paths.filter((path): path is string => typeof path === "string");
}

/** Text currently on disk, or null when it cannot be read or is not text. */
async function readDiskText(path: string): Promise<string | null> {
  try {
    const file = await api.readFile(path);
    if (file.external) return null;
    return file.content;
  } catch {
    return null;
  }
}

async function init(): Promise<void> {
  configureColors({
    getSettings: () => state.settings,
    getRepositories: () => state.recentRepositoryEntries,
    basename,
    onStatus: (message: string) => setStatus(message),
    commit: () => {
      if (!els.settingsDialog?.open) syncSettingsFields();
      state.settingsDirty = true;
      state.settingsRevision += 1;
      saveSettingsNow();
    },
    onChange: () => {
      applySectionColors();
      renderShortLists();
      renderTree();
      colorFileName();
      renderRepositorySkeletons();
    },
  });
  configureRepositoryService();
  applyTheme();
  applySidebarWidth(loadSidebarWidth());
  applySidebarCollapsed(localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1");
  applyFeatureVisibility();
  syncWrapControls();
  updateControls();
  updateStatusLeft();
  wireEvents();
  try {
    scheduleRepositoryLoading("Loading repository", "Restoring your last repository…");
    const snapshot = await api.bootstrap();
    applySnapshot(snapshot);
    await refreshOrganization();
    if (snapshot.notices?.length) {
      handleNotices(snapshot.notices);
    }
    state.updateInfo.currentVersion = state.version;
    state.updateInfo.lastChecked = readLastChecked();
    refreshSettingsDynamic();
    // Start the cached launch check immediately; it is never awaited here.
    void runLaunchUpdateCheck();
    await offerDesktopShortcut();
  } catch (error) {
    setStatus(errText(error));
    setNotice(errText(error), "warn");
  } finally {
    await hideRepositoryLoading();
  }
}

init();
