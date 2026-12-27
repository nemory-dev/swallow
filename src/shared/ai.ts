import type { AppState } from './types.js';

// Verified API contracts, not a claim of inference quality or offline certification.
export const OLLAMA_PROTOCOLS = [
  { version: '0.12.0', supportsContextControls: false },
  { version: '0.24.0', supportsContextControls: true },
  { version: '0.40.4', supportsContextControls: true },
  { version: '0.40.7', supportsContextControls: true },
  { version: '0.40.16', supportsContextControls: true },
  { version: '0.40.26', supportsContextControls: true },
] as const;
export const OLLAMA_PROTOCOL_VERSIONS = OLLAMA_PROTOCOLS.map(protocol => protocol.version);
export const isOllamaModel = (model: string | null | undefined): boolean => !!model?.startsWith('ollama:');
// Historical model identifiers remain in saved records without enabling their providers.
export const explanationProvider = (model: string | null | undefined): string => isOllamaModel(model) ? 'Ollama' : model?.startsWith('chatgpt:') ? 'ChatGPT' : 'AI';
export const pdfAIBlocked = (_state: AppState): boolean => true;
/** Local models always receive an asked-about figure; ChatGPT only after approval for that one question. Web search never does. */
export function questionImage(model: string | null | undefined, approved: boolean, webSearch: boolean): 'local' | 'approved' | 'none' {
  if (webSearch) return 'none';
  if (isOllamaModel(model)) return 'local';
  return approved && !!model?.startsWith('chatgpt:') ? 'approved' : 'none';
}
export function modelListed(state: AppState): boolean { return state.models.some(model => model.slug === state.library.selectedModel); }
export function aiUnavailableReason(state: AppState, desktop: boolean): string | null {
  if (!desktop) return 'AI 학습은 데스크톱 앱에서 로컬 서버를 연결하면 사용할 수 있습니다.';
  if (state.library.selectedModel?.startsWith('chatgpt:')) {
    if (state.chatgpt?.status === 'ready' && modelListed(state)) return null;
    return 'ChatGPT 계정을 연결하고 모델 목록을 확인하세요.';
  }
  if (!state.library.selectedModel && state.chatgpt?.status === 'ready') return '사용 가능한 모델을 선택해 주세요.';
  if (state.ollama?.status === 'checking') return 'Ollama 연결과 모델을 확인하는 중입니다.';
  if (state.ollama?.status !== 'ready') return state.ollama?.message || '실행 중인 Ollama 서버를 연결하세요.';
  return modelListed(state) ? null : '사용 가능한 모델을 선택해 주세요.';
}
