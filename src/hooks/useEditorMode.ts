import { useMemo } from 'react';

/**
 * URL 쿼리스트링(?editor=1)으로 와이어프레임 UI 에디터 활성화 여부를 판별한다.
 * 기본 플레이어 화면에서는 false를 반환하여 에디터 패널·툴바·시트를 완전히 숨긴다.
 */
export function isEditorModeEnabled(search?: string): boolean {
  if (typeof window === 'undefined' && search === undefined) {
    return false;
  }
  const query = search ?? window.location.search;
  return new URLSearchParams(query).get('editor') === '1';
}

export function useEditorMode(): boolean {
  return useMemo(() => isEditorModeEnabled(), []);
}
