/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 *
 * Original work Copyright (c) SwingTheVine
 * Derived from works by Hao-1337 and pixelkat5
 * Modified work Copyright (c) Seris0
 * Modified work Copyright (c) 2025 lsy7851 and Marukyu Marble Contributors
 */
/**
 * Vue App - MAIN World Unlisted Script
 * @description Runs Vue app in MAIN world (page context) for Vue DevTools detection
 */

/**
 * Vue App - MAIN World Unlisted Script
 *
 * NOTE: This imports App.vue here for execution in MAIN world.
 * CSS is extracted to assets/vue-app.css but will be manually injected by content.js
 */
import { defineUnlistedScript } from 'wxt/sandbox';
import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';  // ✅ Import App component here for MAIN world execution
import { chromeStorageCompat } from '@/utils/storageCompat';

export default defineUnlistedScript(() => {
  'use strict';

  // ===== Setup chrome.storage polyfill using existing compatibility layer =====
  if (!window.chrome) {
    window.chrome = {};
  }

  if (!window.chrome.storage) {
    window.chrome.storage = chromeStorageCompat;
  }

  // ===== DOM이 준비될 때까지 대기 =====
  function waitForDOMReady() {
    return new Promise((resolve) => {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
          resolve();
        }, { once: true });
      } else {
        resolve();
      }
    });
  }

  // ===== MapLibre GL 맵 초기화 =====
  function findMapInstance() {
    // 방법 1: 기존 DOM selector 방식
    try {
      const element = document.querySelector("div.absolute.bottom-3.right-3.z-30");
      if (element) {
        const map = element.childNodes[0]?.__click?.[3]?.v;
        if (map && typeof map.version === 'string' && typeof map.flyTo === 'function') {
          return map;
        }
      }
    } catch (e) {}

    // 방법 2: Canvas 요소에서 찾기
    try {
      const canvas = document.querySelector('canvas.maplibregl-canvas');
      if (canvas) {
        // Canvas의 부모 요소들을 순회하며 map 인스턴스 찾기
        let parent = canvas.parentElement;
        while (parent) {
          const keys = Object.keys(parent);
          for (const key of keys) {
            if (key.startsWith('__reactProps') || key.startsWith('__vueParentComponent')) {
              const props = parent[key];
              if (props && props.map && typeof props.map.flyTo === 'function') {
                return props.map;
              }
            }
          }
          parent = parent.parentElement;
        }
      }
    } catch (e) {}

    // 방법 3: 이미 window.mmmap이 설정되어 있는지 확인
    if (window.mmmap && typeof window.mmmap.flyTo === 'function') {
      return window.mmmap;
    }

    // 방법 4: window 객체에서 MapLibre 인스턴스 찾기
    try {
      for (const key of Object.keys(window)) {
        const obj = window[key];
        if (obj && typeof obj === 'object' && typeof obj.flyTo === 'function' && typeof obj.version === 'string') {
          return obj;
        }
      }
    } catch (e) {}

    return null;
  }

  function initializeMapReference() {
    const observer = new MutationObserver(() => {
      const map = findMapInstance();

      if (map) {
        window.mmmap = map;
        observer.disconnect();
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });

    // 즉시 한 번 시도
    setTimeout(() => {
      const map = findMapInstance();
      if (map) {
        window.mmmap = map;
        observer.disconnect();
      }
    }, 1000);
  }

  // ===== @property를 document 레벨에 호이스트 =====
  // Shadow DOM 스타일시트에서는 @property가 등록되지 않는 브라우저 제약이 있음.
  // CSS에서 @property 규칙을 추출하여 document 레벨에 등록하면
  // Shadow DOM 내부에서도 initial-value와 inherits: false 시맨틱이 정상 동작함.
  function hoistPropertyRules(cssText) {
    const propertyRules = cssText.match(/@property\s+--[\w-]+\s*\{[^}]*\}/g);
    if (!propertyRules) return;

    const style = document.createElement('style');
    style.textContent = propertyRules.join('\n');
    document.head.appendChild(style);
  }

  // ===== Shadow DOM에 CSS 로드 =====
  async function loadCSSIntoShadow(shadowRoot) {
    // vue-app.css URL을 찾기 위해 현재 스크립트의 base URL 사용
    const currentScript = document.querySelector('script[src*="vue-app.js"]');
    if (!currentScript) return;

    const baseUrl = new URL('.', currentScript.src).href;
    const cssUrl = `${baseUrl}assets/vue-app.css`;

    try {
      const response = await fetch(cssUrl);
      if (!response.ok) return;
      let cssText = await response.text();

      // Shadow DOM 내부에서는 :root가 매칭되지 않으므로 :host로 치환
      cssText = cssText.replaceAll(':root', ':host');

      // @property 규칙을 document 레벨에 등록
      // (Shadow DOM 스타일시트에서는 @property가 등록되지 않으므로,
      //  document 레벨에 호이스트하여 initial-value/inherits 시맨틱을 보존)
      hoistPropertyRules(cssText);

      const style = document.createElement('style');
      style.textContent = cssText;
      shadowRoot.prepend(style);
    } catch {
      // CSS load failed silently
    }
  }

  // ===== Vue App 초기화 =====
  async function initVueApp() {
    await waitForDOMReady();

    // 맵 초기화 시작 (비동기, 백그라운드에서 실행)
    initializeMapReference();

    // Shadow DOM 호스트 생성
    const host = document.createElement('marukyu-marble-ui');
    document.body.appendChild(host);

    // Open Shadow Root 연결
    const shadowRoot = host.attachShadow({ mode: 'open' });

    // Vue app container를 Shadow Root 내부에 생성
    const container = document.createElement('div');
    container.id = 'wxt-my-overlay';
    container.className = 'absolute! top-0 left-0';
    shadowRoot.appendChild(container);

    // CSS를 Shadow Root에 로드
    await loadCSSIntoShadow(shadowRoot);

    // Pinia 생성
    const pinia = createPinia();

    // Vue app 생성
    const app = createApp(App);
    app.use(pinia);
    // 모달은 패널의 위치와 스크롤에 영향받지 않도록 같은 Shadow Root에 렌더링한다.
    app.provide('overlayRoot', container);

    // 개발 모드에서 Vue DevTools 활성화
    if (import.meta.env.DEV) {
      app.config.devtools = true;
      app.config.performance = true;
    }

    // 마운트
    app.mount(container);
  }

  // Vue App 초기화 실행
  initVueApp().catch(() => {
    // Initialization error silently ignored
  });
});
