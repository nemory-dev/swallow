import { useLanguage } from './LanguageContext.js';
import type { SpeechCommand, SpeechState } from '../shared/types.js';

/** One place to start, pause and stop, next to the text being read. */
export function StudyListening({ label, playing, status, hasVoice, disabled, controlDisabled, listen, control }: {
  label: string; playing: boolean; status: SpeechState['status'];
  /** Undefined until the installed voices are known. */
  hasVoice: boolean | undefined;
  disabled: boolean; controlDisabled: boolean;
  listen: () => void; control: (command: SpeechCommand) => void;
}) {
  const { t } = useLanguage();
  const active = playing && status !== 'idle';
  // The first button keeps its element while its meaning changes, so keyboard focus stays on it.
  return <div className={`listening${active ? ' is-playing' : ''}`} role="group" aria-label={label}>
    <button type="button" className="text-button" title={hasVoice === false ? t('speech.noLocalVoice') : undefined}
      disabled={active ? controlDisabled : disabled || !hasVoice}
      onClick={() => active ? control(status === 'paused' ? 'resume' : 'pause') : listen()}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {active && status === 'speaking' ? <path d="M9 6v12M15 6v12" /> : active ? <path d="m8 5 11 7-11 7z" />
          : <><path d="M4 10v4h4l5 4V6L8 10z" /><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11" /></>}
      </svg>
      {active ? t(status === 'paused' ? 'speech.resumeListening' : 'speech.pause') : hasVoice === false ? t('speech.none') : label}
    </button>
    {active && <button type="button" className="text-button" disabled={controlDisabled} onClick={() => control('stop')}>{t('speech.stopListening')}</button>}
  </div>;
}
