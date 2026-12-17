import { createRoot } from 'react-dom/client';
import { parseBlock } from '../core/persistent-format';
import type { MeasureText } from '../layout/types';
import { DEFAULT_PROFILE } from '../render/profile';
import { MessagesContext } from '../i18n/react';
import {
  DEFAULT_APP_SETTINGS,
  messagesOf,
  sameLook,
  withAppSettings,
  type AppSettings,
} from '../settings/app-settings';
import { MapViewer, type ViewerState } from './MapViewer';
import '../editor/theme.css';
import '../editor/editor.css';
import '../editor/components/chrome.css';
import './viewer.css';

export type { ViewerState } from './MapViewer';

export interface ViewerOptions {
  /** The code block's text, between its fences. */
  text: string;
  measureText: MeasureText;
  /** The user's app settings (the emphasis hue), as in the editor; the defaults when omitted. */
  appSettings?: AppSettings;
  /** The host's languages for the language 自動, as in the editor. */
  languages?: readonly string[];
  /** Upper bound of the height the viewer chooses, read once it is in the page. */
  maxHeight?: () => number;
  /** Fill the container, as in a modal, instead of choosing a height. */
  fill?: boolean;
  /** Start from what another viewer showed. */
  initial?: ViewerState;
  /** Enter or the button at the top right: open a larger view from what is shown now. */
  onExpand?: (state: ViewerState) => void;
  /** Esc with nothing to bring back: let go, e.g. close the modal. Unset: the map blurs. */
  onLeave?: () => void;
  /** Take focus at start, as in a modal. */
  autoFocus?: boolean;
}

export interface MapViewerHandle {
  /** The user changed the app settings: drawn at once, keeping what the viewer shows. */
  setAppSettings: (settings: AppSettings) => void;
  dispose: () => void;
}

/**
 * Shows a map code block to look at. Throws, before anything is
 * drawn, when the text is no map, so the host can show the source and the reason instead.
 * Needs no platform: it reads nothing and writes nothing.
 */
export function mountMapViewer(container: HTMLElement, options: ViewerOptions): MapViewerHandle {
  const map = parseBlock(options.text);
  const root = createRoot(container);
  const baseProfile = DEFAULT_PROFILE;
  const settings = options.appSettings ?? DEFAULT_APP_SETTINGS;
  let profile = withAppSettings(baseProfile, settings, options.languages);
  let messages = messagesOf(settings, options.languages);
  // Rendered again with the same root, so the viewer keeps its camera and folds.
  const render = () =>
    root.render(
      <MessagesContext.Provider value={messages}>
        <MapViewer
          map={map}
          measureText={options.measureText}
          profile={profile}
          maxHeight={options.maxHeight}
          fill={options.fill}
          initial={options.initial}
          onExpand={options.onExpand}
          onLeave={options.onLeave}
          autoFocus={options.autoFocus}
        />
      </MessagesContext.Provider>,
    );
  render();
  let disposed = false;
  return {
    setAppSettings(settings) {
      const next = messagesOf(settings, options.languages);
      const nextProfile = withAppSettings(baseProfile, settings, options.languages);
      if (disposed || (sameLook(nextProfile, profile) && next === messages)) return;
      profile = nextProfile;
      messages = next;
      render();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.unmount();
    },
  };
}
