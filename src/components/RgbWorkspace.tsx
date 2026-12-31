import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEventHandler,
  type ReactNode
} from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../i18n';
type Tab = 'onboard' | 'custom' | 'rhythm';
const ToolbarContext = createContext<{
  actions: HTMLElement | null;
  notices: HTMLElement | null;
  profiles: HTMLElement | null;
}>({
  actions: null,
  notices: null,
  profiles: null
});

/** Slots move controls without moving the editor's session or update queue. */
export function RgbToolbarSlot({
  children,
  visible = true,
  notice = false,
  profile = false
}: {
  children: ReactNode;
  visible?: boolean;
  notice?: boolean;
  profile?: boolean;
}) {
  const hosts = useContext(ToolbarContext);
  const host = profile ? hosts.profiles : notice ? hosts.notices : hosts.actions;
  return visible && host ? createPortal(children, host) : null;
}
type RgbWorkspaceProps = { children: ReactNode } & (
  | { localPreview: true }
  | {
      localPreview?: false;
      tab: Tab;
      onTab: (tab: Tab) => void;
      disabled: boolean;
      output: Tab;
      showRhythm?: boolean;
    }
);

export function RgbWorkspace(props: RgbWorkspaceProps) {
  const { children, localPreview } = props;
  const output = localPreview ? 'onboard' : props.output;
  const { tr } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  const [actions, setActions] = useState<HTMLDivElement | null>(null);
  const [profiles, setProfiles] = useState<HTMLDivElement | null>(null);
  const [notices, setNotices] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const header = root.current
      ?.closest('.workspace')
      ?.querySelector<HTMLElement>(':scope > .topbar');
    if (!header) {
      return;
    }
    const measure = () =>
      root.current?.style.setProperty(
        '--rgb-toolbar-top',
        `${header.getBoundingClientRect().height}px`
      );
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    measure();
    return () => observer.disconnect();
  }, []);
  return (
    <ToolbarContext.Provider
      value={{
        actions,
        notices,
        profiles
      }}
    >
      <div ref={root} className="page settings-page rgb-settings-page page-enter">
        <header className="rgb-page-heading">
          <h1>RGB</h1>
        </header>
        <div className="rgb-workspace-toolbar">
          {!localPreview && (
            <div className="rgb-editor-tabs" role="group" aria-label={tr('RGB mode')}>
              {(
                [
                  ['onboard', 'Onboard Effects'],
                  ['custom', 'Custom Effects'],
                  ['rhythm', 'Rhythm Sync']
                ] as const
              )
                .filter(([id]) => id !== 'rhythm' || props.showRhythm !== false)
                .map(([id, name]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={props.tab === id}
                    disabled={props.disabled}
                    onClick={() => props.onTab(id)}
                  >
                    {tr(name)}
                  </button>
                ))}
            </div>
          )}
          <div className="rgb-toolbar-output">
            <span
              className={`rgb-output-state ${output !== 'onboard' ? 'is-running' : ''}`}
              role="status"
            >
              <i aria-hidden="true" />
              {tr(
                localPreview
                  ? 'Local preview'
                  : output === 'custom'
                    ? 'Output: Custom'
                    : output === 'rhythm'
                      ? 'Output: Rhythm'
                      : 'Using onboard lighting'
              )}
            </span>
            <div className="rgb-toolbar-actions" ref={setActions} />
          </div>
          <div className="rgb-toolbar-profiles" ref={setProfiles} />
          <div className="rgb-toolbar-notices" ref={setNotices} />
        </div>
        {children}
      </div>
    </ToolbarContext.Provider>
  );
}
export function RgbPreviewPanel({
  source,
  hint,
  actions,
  footer,
  onKeyDown,
  children
}: {
  source: string;
  hint?: string;
  actions?: ReactNode;
  footer?: ReactNode;
  onKeyDown?: KeyboardEventHandler<HTMLElement>;
  children: ReactNode;
}) {
  const { tr } = useI18n();
  return (
    <section
      className="rgb-preview-panel"
      aria-label={tr('Lighting preview')}
      onKeyDown={onKeyDown}
    >
      <div className="rgb-preview-heading">
        <div>
          <span className="rgb-preview-source">{source}</span>
          {hint && <span className="rgb-preview-hint">{hint}</span>}
        </div>
        {actions}
      </div>
      <div className="rgb-preview-stage">{children}</div>
      {footer && <div className="rgb-preview-tools">{footer}</div>}
    </section>
  );
}
