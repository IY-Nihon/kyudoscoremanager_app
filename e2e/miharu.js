/**
 * 画面の見張り役（2026-12-29 本人「全画面全パターン全ポップアップ全入力画面など画面に関わるもの全て」）。
 *
 * E2E を MIHARU=1 で流すと、配り口（scripts/e2e-server.mjs）がこれを頁に足す。画面が変わって落ち着くたびに、いちばん上の層
 *（窓があれば窓、無ければ頁）を調べ、見つけたことと画面の写しを配り口へ送る。検査の中身は変えない。
 * 結果は .miharu/ に貯まる。まとめるのは scripts/miharu-matome.mjs
 *
 * 見るもの：押す物＝画面の外・流しても届かない・ほかの物が重なる・小さい ／ 字＝縦に折れる・切れる・重なる・小さい・薄い
 */
(() => {
  if (window.__見張り) return;
  window.__見張り = true;
  const 出した = new Set();
  const 写した = new Set();
  const 送る = (種, 中) => {
    const 体 = JSON.stringify({ 種, 幅: innerWidth, 高: innerHeight, 道: location.pathname, ...中 });
    try {
      const x = new XMLHttpRequest();
      x.open('POST', '/__miharu');
      x.send(体);
    } catch {
      /* 見張りのせいで検査を落とさない */
    }
  };
  const 型 = (e) => getComputedStyle(e);
  const ならす = (字) =>
    (字 || '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[0-9０-９]+/g, '#')
      .slice(0, 40);
  const 名 = (e) =>
    ならす(
      e.getAttribute?.('aria-label') || e.dataset?.testid || e.textContent || e.placeholder || e.tagName
    );
  const 見える = (e) =>
    e.getClientRects().length > 0 &&
    (!e.checkVisibility || e.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
  const 広い = (e) => {
    const b = e.getBoundingClientRect();
    return b.width >= innerWidth * 0.9 && b.height >= innerHeight * 0.9;
  };
  /**
   * いちばん上の層。画面の何か所かを突いて、いちばん多く当たった body 直下の箱を選ぶ。
   * RN web の Modal は body 直下に置かれるが、role="dialog" は出入りの動きの間や AppDialog で当てにならない
   */
  const 層 = () => {
    const 数 = new Map();
    for (const x of [0.5, 0.1, 0.9])
      for (const y of [0.5, 0.05, 0.95]) {
        let e = document.elementFromPoint(innerWidth * x, innerHeight * y);
        while (e && e.parentElement && e.parentElement !== document.body) e = e.parentElement;
        if (e) 数.set(e, (数.get(e) || 0) + 1);
      }
    const 勝ち = [...数].sort((a, b) => b[1] - a[1])[0];
    return (勝ち && 勝ち[0]) || document.getElementById('root') || document.body;
  };
  const 流せる親 = (e, 軸) => {
    for (let p = e.parentElement; p; p = p.parentElement) {
      const s = 型(p);
      if (軸 === 'y' && /auto|scroll/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) return p;
      if (軸 === 'x' && /auto|scroll/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) return p;
    }
    return null;
  };
  /** 流す箱や隠す箱で切られたあとの、見えている四角 */
  const 切ったあと = (e) => {
    const b = e.getBoundingClientRect();
    let [l, t, r, d] = [b.left, b.top, b.right, b.bottom];
    for (let p = e.parentElement; p; p = p.parentElement) {
      const s = 型(p);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const q = p.getBoundingClientRect();
      l = Math.max(l, q.left);
      t = Math.max(t, q.top);
      r = Math.min(r, q.right);
      d = Math.min(d, q.bottom);
    }
    return { l: Math.max(0, l), t: Math.max(0, t), r: Math.min(innerWidth, r), d: Math.min(innerHeight, d) };
  };
  const 色を読む = (字) => {
    const m = 字.match(/[\d.]+/g);
    return m ? [Number(m[0]), Number(m[1]), Number(m[2]), m[3] === undefined ? 1 : Number(m[3])] : null;
  };
  const 明るさ = ([r, g, b]) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const 地の色 = (e) => {
    for (let p = e; p; p = p.parentElement) {
      const s = 型(p);
      if (s.backgroundImage !== 'none') return null;
      const c = 色を読む(s.backgroundColor);
      if (c && c[3] > 0.95) return c;
      if (c && c[3] > 0.05) return null;
    }
    return [255, 255, 255, 1];
  };
  const 調べる = () => {
    const 根 = 層();
    const 出 = [];
    const 足す = (何, e, 詳) => {
      const 札 = `${何}|${名(e)}|${innerWidth}x${innerHeight}`;
      if (出した.has(札)) return;
      出した.add(札);
      const b = e.getBoundingClientRect();
      出.push({ 何, 名: 名(e), 詳, 箱: [b.left, b.top, b.width, b.height].map(Math.round) });
    };
    const 押す物 = [
      ...根.querySelectorAll(
        '[role="button"],[role="tab"],[role="radio"],[role="switch"],[role="checkbox"],[role="link"],[tabindex="0"],button,input,textarea,select,a[href]'
      ),
    ].filter(
      (e) =>
        見える(e) && 型(e).pointerEvents !== 'none' && !e.closest('[aria-hidden="true"]') && e.type !== 'file'
    );
    for (const e of 押す物) {
      const b = e.getBoundingClientRect();
      if (b.width < 2 || b.height < 2 || 広い(e)) continue;
      const 横 = 流せる親(e, 'x');
      const 縦 = 流せる親(e, 'y');
      if (!横 && (b.right > innerWidth + 2 || b.left < -2) && b.width < innerWidth * 1.5)
        足す('押す物が横にはみ出す', e, `左${b.left | 0} 右${b.right | 0}`);
      const cx = b.left + b.width / 2;
      const cy = b.top + b.height / 2;
      if (!縦 && (cy > innerHeight || cy < 0) && !横)
        足す('押す物が画面の外で、流しても届かない', e, `縦の真ん中 ${cy | 0}`);
      const 見 = 切ったあと(e);
      if (見.r - 見.l > 6 && 見.d - 見.t > 6) {
        const 点 = [(見.l + 見.r) / 2, (見.t + 見.d) / 2];
        const 当 = document.elementFromPoint(...点);
        const 幕 = (() => {
          for (let p = 当; p && !p.contains(e); p = p.parentElement)
            if (
              広い(p) ||
              (!p.textContent.trim() && p.offsetWidth * p.offsetHeight > innerWidth * innerHeight * 0.3)
            )
              return true;
          return false;
        })();
        if (
          当 &&
          !幕 &&
          !e.contains(当) &&
          !当.contains(e) &&
          根.contains(当) &&
          !(e.labels && [...e.labels].some((x) => x.contains(当)))
        )
          足す('押す物の上に、ほかの物が重なる', e, `上の物：${名(当)}`);
        // 切られて一部しか見えないのに、流す箱が無い
        if (!縦 && !横 && b.width > 0 && (見.r - 見.l) * (見.d - 見.t) < b.width * b.height * 0.6)
          足す('押す物が切れている', e, `見えるのは ${(見.r - 見.l) | 0}x${(見.d - 見.t) | 0}`);
      }
      if (
        b.bottom > innerHeight - 14 &&
        b.top < innerHeight - 8 &&
        b.right > innerWidth * 0.32 &&
        b.left < innerWidth * 0.68 &&
        !縦
      )
        足す('下のホームバーに重なる', e, `下まで ${(innerHeight - b.bottom) | 0}px`);
      if ((b.width < 28 || b.height < 28) && !/^(INPUT|TEXTAREA|A)$/.test(e.tagName))
        足す('押す物が小さい', e, `${b.width | 0}x${b.height | 0}`);
    }
    // 字
    const 字たち = [];
    for (const e of 根.querySelectorAll('[dir="auto"],span,p,h1,h2,h3')) {
      if (e.closest('svg,[aria-hidden="true"]') || !見える(e)) continue;
      const 直 = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!直) continue;
      const s = 型(e);
      const 中身 = e.textContent.trim();
      if (/ionicons|icon/i.test(s.fontFamily) || /^[\ue000-\uf8ff]+$/.test(中身)) continue;
      const b = e.getBoundingClientRect();
      const 大 = parseFloat(s.fontSize);
      const 行高 = parseFloat(s.lineHeight) || 大 * 1.3;
      const 行 = Math.round(b.height / 行高);
      if (b.width < 1) continue;
      if (行 >= 3 && b.width < 大 * 3.2 && 中身.length > 4)
        足す('字が縦に折れる', e, `${行}行 幅${b.width | 0}`);
      if (s.overflow !== 'visible' && e.scrollWidth > e.clientWidth + 2 && s.whiteSpace !== 'normal')
        足す('字が途中で切れる（…）', e, `見える幅 ${e.clientWidth} / ${e.scrollWidth}`);
      if (s.webkitLineClamp !== 'none' && e.scrollHeight > e.clientHeight + 3)
        足す('字が途中で切れる（行）', e, `${e.clientHeight} / ${e.scrollHeight}`);
      const 見 = 切ったあと(e);
      const 横 = 流せる親(e, 'x');
      const 縦 = 流せる親(e, 'y');
      if (
        !横 &&
        !縦 &&
        (見.r - 見.l < b.width - 3 || 見.d - 見.t < b.height - 4) &&
        b.top < innerHeight &&
        b.bottom > 0
      )
        足す(
          '字が箱で切れて読めない',
          e,
          `見える ${(見.r - 見.l) | 0}x${(見.d - 見.t) | 0} / ${b.width | 0}x${b.height | 0}`
        );
      if (大 < 10) 足す('字が小さい', e, `${大}px`);
      const 前 = 色を読む(s.color);
      const 後 = 地の色(e);
      if (前 && 後 && 前[3] > 0.9 && parseFloat(s.opacity) > 0.9) {
        const [x, y] = [明るさ(前), 明るさ(後)].sort((a, c) => c - a);
        const 比 = (x + 0.05) / (y + 0.05);
        if (比 < 2.5) 足す('字が薄い', e, `比 ${比.toFixed(1)} ${s.color} / ${後.slice(0, 3)}`);
      }
      if (見.r - 見.l > 4 && 見.d - 見.t > 4) 字たち.push([e, 見]);
    }
    if (字たち.length < 400)
      for (let i = 0; i < 字たち.length; i++)
        for (let j = i + 1; j < 字たち.length; j++) {
          const [a, p] = 字たち[i];
          const [c, q] = 字たち[j];
          if (a.contains(c) || c.contains(a)) continue;
          const w = Math.min(p.r, q.r) - Math.max(p.l, q.l);
          const h = Math.min(p.d, q.d) - Math.max(p.t, q.t);
          if (w < 5 || h < 6) continue;
          // 片方が下に隠れているだけ（上に別の札が載っている）なら、字どうしは重なって見えない
          const 点 = [Math.max(p.l, q.l) + w / 2, Math.max(p.t, q.t) + h / 2];
          const 積 = document.elementsFromPoint(...点);
          const [ia, ic] = [積.indexOf(a), 積.indexOf(c)];
          if (ia < 0 || ic < 0) continue;
          const 間 = 積.slice(Math.min(ia, ic), Math.max(ia, ic));
          if (間.some((e) => (色を読む(型(e).backgroundColor) || [0, 0, 0, 0])[3] > 0.9)) continue;
          足す('字と字が重なる', a, `相手：${名(c)}`);
        }
    if (document.documentElement.scrollWidth > innerWidth + 2)
      足す('頁が横に流れる', document.documentElement, `${document.documentElement.scrollWidth}`);
    // 画面の写し。押す物と見出しの並びが同じなら 1 回だけ
    const 形 = `${innerWidth}x${innerHeight}|${[...new Set(押す物.map(名))].slice(0, 60).join(',')}|${[
      ...根.querySelectorAll('[data-testid]'),
    ]
      .map((e) => ならす(e.dataset.testid))
      .filter((v, i, a) => a.indexOf(v) === i)
      .join(',')}`;
    let 印 = 5381;
    for (let i = 0; i < 形.length; i++) 印 = ((印 * 33) ^ 形.charCodeAt(i)) >>> 0;
    if (!写した.has(印) && 写した.size < 60) {
      写した.add(印);
      const 書 = document.documentElement.cloneNode(true);
      書.querySelectorAll('script,noscript,style,link[rel="stylesheet"]').forEach((e) => e.remove());
      const 元 = [...document.documentElement.querySelectorAll('*')].filter(
        (e) => !/^(SCRIPT|NOSCRIPT|STYLE)$/.test(e.tagName)
      );
      const 写 = [...書.querySelectorAll('*')];
      if (元.length === 写.length)
        元.forEach((e, i) => {
          if (e.scrollTop) 写[i].setAttribute('data-ue', e.scrollTop);
          if (e.scrollLeft) 写[i].setAttribute('data-hidari', e.scrollLeft);
          if (/^(INPUT|TEXTAREA)$/.test(e.tagName) && e.type !== 'password') {
            写[i].setAttribute('value', e.value);
            if (e.tagName === 'TEXTAREA') 写[i].textContent = e.value;
          }
        });
      const css = [...document.styleSheets]
        .map((s) => {
          try {
            return [...s.cssRules].map((r) => r.cssText).join('\n');
          } catch {
            return '';
          }
        })
        .join('\n');
      送る('写し', {
        印: String(印),
        題: ならす(根.textContent).slice(0, 40),
        窓か: 根.id !== 'root',
        html: 書.innerHTML,
        css,
      });
    }
    if (出.length) 送る('見つけた', { 印: String(印), 出 });
  };
  let 札 = null;
  let 最後 = 0;
  const 予約 = () => {
    clearTimeout(札);
    // 動いている間は待つ。動き続けても 2 秒に 1 回は見る
    札 = setTimeout(
      () => {
        最後 = Date.now();
        try {
          調べる();
        } catch (e) {
          送る('見張りの誤り', { 文: String(e && e.stack).slice(0, 400) });
        }
      },
      Date.now() - 最後 > 2000 ? 350 : 700
    );
  };
  new MutationObserver(予約).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  addEventListener('scroll', 予約, true);
  addEventListener('resize', 予約);
})();
