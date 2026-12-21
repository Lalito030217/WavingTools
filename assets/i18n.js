/* assets/i18n.js - Internationalization for WavingTools (Default: EN) */
window.WavingI18N = (() => {
  const LANG_KEY = "waving_lang";
  const DEFAULT_LANG = "en";
  const SUPPORTED = ["en", "es", "pt", "it", "ja"];

  const DICT = {
    en: {
      "nav.allTools": "← All Tools",
      "nav.backHome": "Back to Home",
      "unit.metric": "Metric (m)",
      "unit.imperial": "Imperial (ft)",
      "card.available": "Available",
      "card.open": "Open Calculator →",
      "footer.tagline": "100% Client-Side · Acoustic & Studio Engineering Utilities",

      "home.heroTitle": "Acoustic Engineering & Studio Calculators",
      "home.heroSub": "Fast, client-side tools to analyze room acoustics, monitor placement, tempo timing, cabling, and wave physics—in metric or imperial units.",
      "home.t1.title": "Room Mode & Standing Wave Analyzer",
      "home.t1.desc": "Calculate axial, tangential, and oblique room resonances, Schroeder frequency, and low-frequency pressure nodes from room dimensions. Includes 3D modal distribution maps, frequency clustering alerts, and bass trap placement zones.",
      "home.t2.title": "RT60 Reverberation Time Calculator",
      "home.t2.desc": "Estimate multi-band reverberation decay time (Sabine & Eyring) across octave bands from 125 Hz to 4 kHz. Combine wall, floor, and ceiling materials with custom absorption coefficients, air attenuation, and acoustic panel simulation.",
      "home.t3.title": "SBIR & Monitor Placement",
      "home.t3.desc": "Calculate boundary interference cancellations and peaks based on monitor or subwoofer distance to walls. includes 3D modeling with 6 boundaries, rear-wall LBIR, a 2D interactive plane, and a crossover with a subwoofer.",
      "home.t4.title": "BPM to ms & Hz",
      "home.t4.desc": "Convert project tempo into milliseconds and hertz for delays, reverb pre-delay, LFOs, and sidechain timing. Tap tempo, 3/4 and 6/8 time signatures, visual/audible pulse, and one-click copying.",
      "home.t5.title": "Speaker Cable Gauge (AWG & mm²)",
      "home.t5.desc": "Determine recommended wire gauge and signal/power loss based on cable run length, RMS power, and impedance. Effective damping factor, OFC copper vs. CCA, and parallel loads (2 Ω / 4 Ω / 8 Ω).",
      "home.t6.title": "Wavelength, Frequency & Phase Station",
      "home.t6.desc": "Visualize the physical size of a sound wave (λ = c/f) and its fractions (λ/2, λ/4) at real scale. bidirectional conversion, musical note + cents, phase offset in degrees, 3:1 rule, and samples for DAW (44.1 / 48 / 96 kHz)."
    },
    es: {
      "nav.allTools": "← Todas las herramientas",
      "nav.backHome": "Volver al inicio",
      "unit.metric": "Métrico (m)",
      "unit.imperial": "Imperial (ft)",
      "card.available": "Disponible",
      "card.open": "Abrir calculadora →",
      "footer.tagline": "100% Client-Side · Utilidades de Acústica e Ingeniería de Estudio",

      "home.heroTitle": "Calculadoras de Acústica e Ingeniería de Estudio",
      "home.heroSub": "Herramientas rápidas 100% en tu navegador para analizar modos de sala, ubicación de monitores, tiempos de mezcla, cableado y ondas sonoras.",
      "home.t1.title": "Analizador de modos de sala y ondas estacionarias",
      "home.t1.desc": "Calcula las resonancias axiales, tangenciales y oblicuas de una sala, la frecuencia de Schroeder y los nodos de presión de baja frecuencia a partir de las dimensiones de la sala. Incluye mapas de distribución modal en 3D, alertas sobre la concentración de frecuencias y zonas para la colocación de trampas de graves.",
      "home.t2.title": "Calculadora de tiempo de reverberación RT60",
      "home.t2.desc": "Estime el tiempo de reverberación multibanda (según Sabine y Eyring) en bandas de octava, desde 125 Hz hasta 4 kHz. Combine materiales de paredes, suelos y techos —con coeficientes de absorción personalizados—, la atenuación en el aire y la simulación de paneles acústicos.",
      "home.t3.title": "SBIR y colocación de monitores",
      "home.t3.desc": "Calcula las cancelaciones y los picos por interferencia en los límites (paredes) en función de la distancia de los monitores o del subwoofer a dichas superficies. Incluye modelado 3D con 6 límites, análisis de reflexiones en la pared trasera (LBIR), un plano interactivo 2D y la integración mediante crossover con un subwoofer.",
      "home.t4.title": "BPM a ms y Hz",
      "home.t4.desc": "Convierte el tempo del proyecto a milisegundos y hercios para retardos (delays), pre-retardo de reverberación, LFO y tiempos de sidechain. Incluye función «tap tempo», compases de 3/4 y 6/8, pulso visual/sonoro y copia con un solo clic",
      "home.t5.title": "Calibre de cable para altavoces (AWG)",
      "home.t5.desc": "Determina el calibre de cable recomendado y la pérdida de señal o potencia en función de la longitud del tendido de cable, la potencia RMS y la impedancia. Considera el factor de amortiguamiento efectivo, la diferencia entre cobre OFC y CCA, y las cargas en paralelo (2 Ω / 4 Ω / 8 Ω).",
      "home.t6.title": "Estación de longitud de onda, frecuencia y fase",
      "home.t6.desc": "Visualiza el tamaño físico de una onda sonora (λ = c/f) y sus fracciones (λ/2, λ/4) a escala real. Incluye conversión bidireccional, nota musical + cents, desfase en grados, regla 3:1 y muestras para DAW (44,1 / 48 / 96 kHz)."
    },
    pt: {
      "nav.allTools": "← Todas as ferramentas",
      "nav.backHome": "Voltar ao início",
      "unit.metric": "Métrico (m)",
      "unit.imperial": "Imperial (ft)",
      "card.available": "Disponível",
      "card.open": "Abrir calculadora →",
      "footer.tagline": "100% Client-Side · Utilitários de Acústica e Engenharia de Estúdio",

      "home.heroTitle": "Calculadoras de Acústica e Engenharia de Estúdio",
      "home.heroSub": "Ferramentas rápidas no navegador para analisar modos de sala, posicionamento de monitores, tempos de mixagem, cabos e ondas sonoras.",
      "home.t1.title": "Analisador de Modos de Sala e Ondas Estacionárias",
      "home.t1.desc": "Calcule as ressonâncias axiais, tangenciais e oblíquas de uma sala, a frequência de Schroeder e os nós de pressão de baixa frequência a partir das dimensões do ambiente. Inclui mapas de distribuição modal em 3D, alertas sobre o agrupamento de frequências e zonas para o posicionamento de armadilhas de graves (bass traps).",
      "home.t2.title": "Calculadora de tempo de reverberação RT60",
      "home.t2.desc": "Estime o tempo de decaimento da reverberação em múltiplas bandas (segundo Sabine e Eyring) ao longo de bandas de oitava, de 125 Hz a 4 kHz. Combine materiais de paredes, piso e teto — utilizando coeficientes de absorção personalizados — com a atenuação pelo ar e a simulação de painéis acústicos.",
      "home.t3.title": "SBIR e alocação de monitores",
      "home.t3.desc": "Calcule cancelamentos e picos de interferência de contorno com base na distância de monitores ou subwoofers em relação às paredes. Inclui modelagem 3D com 6 superfícies delimitadoras, cálculo de reflexões da parede traseira (LBIR), um plano interativo 2D e a configuração de crossover com um subwoofer.",
      "home.t4.title": "BPM para ms e Hz",
      "home.t4.desc": "Converta o andamento (tempo) do projeto em milissegundos e hertz para uso em delays, pré-delay de reverbs, LFOs e temporização de sidechain. Inclui recurso de tap tempo, compassos 3/4 e 6/8, pulso visual/sonoro e cópia com um único clique.",
      "home.t5.title": "Bitola de cabo para alto-falante (AWG))",
      "home.t5.desc": "Determine a bitola de fio recomendada e a perda de sinal/potência com base no comprimento do cabeamento, potência RMS e impedância. Fator de amortecimento efetivo, cobre OFC versus CCA e cargas em paralelo (2 Ω / 4 Ω / 8 Ω).",
      "home.t6.title": "Estação de Comprimento de Onda, Frequência e Fase",
      "home.t6.desc": "isualize o tamanho físico de uma onda sonora (λ = c/f) e suas frações (λ/2, λ/4) em escala real. Conversão bidirecional, nota musical + centésimos (cents), deslocamento de fase em graus, regra 3:1 e valores em amostras (samples) para DAW (44,1 / 48 / 96 kHz)."
    },
    it: {
      "nav.allTools": "← Tutti gli strumenti",
      "nav.backHome": "Torna alla home",
      "unit.metric": "Metrico (m)",
      "unit.imperial": "Imperiale (ft)",
      "card.available": "Disponibile",
      "card.open": "Apri calcolatore →",
      "footer.tagline": "100% Client-Side · Strumenti di Acustica e Ingegneria da Studio",

      "home.heroTitle": "Calcolatori di Acustica e Ingegneria da Studio",
      "home.heroSub": "Strumenti veloci nel browser per analizzare modi della stanza, posizionamento monitor, tempi di mix, cavi e onde sonore.",
      "home.t1.title": "Analizzatore di modi ambientali e onde stazionarie",
      "home.t1.desc": "Calcola le risonanze assiali, tangenziali e oblique della stanza, la frequenza di Schroeder e i nodi di pressione a bassa frequenza a partire dalle dimensioni della stanza. Include mappe di distribuzione modale 3D, avvisi di raggruppamento di frequenze e zone di posizionamento delle trappole per bassi.",
      "home.t2.title": "Calcolatore del tempo di riverberazione RT60",
      "home.t2.desc": "Stimare il tempo di decadimento del riverbero multibanda (secondo Sabine ed Eyring) per bande di ottava, da 125 Hz a 4 kHz. Integrare materiali per pareti, pavimenti e soffitti con coefficienti di assorbimento personalizzati, tenendo conto dell'attenuazione dell'aria e della simulazione di pannelli acustici.",
      "home.t3.title": "SBIR e Posizionamento di monitor",
      "home.t3.desc": "Calcola le cancellazioni e i picchi dovuti alle interferenze dei contorni, in base alla distanza di monitor o subwoofer dalle pareti. Include la modellazione 3D con 6 superfici delimitanti, l'analisi LBIR (riflessione dalla parete posteriore), un piano interattivo 2D e la gestione del crossover con un subwoofer.",
      "home.t4.title": "Convertitore da BPM a ms e Hz",
      "home.t4.desc": "Converti il ​​tempo del progetto in millisecondi e hertz per delay, pre-delay del riverbero, LFO e timing del sidechain. Include funzione tap tempo, indicazioni di tempo in 3/4 e 6/8, impulso visivo/udibile e copia con un solo clic.",
      "home.t5.title": "Sezione del cavo per diffusori (AWG)",
      "home.t5.desc": "Determinazione della sezione del cavo consigliata e della perdita di segnale/potenza in base alla lunghezza del collegamento, alla potenza RMS e all'impedenza. Fattore di smorzamento effettivo, confronto tra rame OFC e CCA, e carichi in parallelo (2 Ω / 4 Ω / 8 Ω).",
      "home.t6.title": "Stazione per lunghezza d'onda, frequenza e fase",
      "home.t6.desc": "Visualizza le dimensioni fisiche di un'onda sonora (λ = c/f) e delle sue frazioni (λ/2, λ/4) in scala reale. Include conversione bidirezionale, nota musicale + cent, sfasamento in gradi, regola del 3:1 e valori in campioni per DAW (44,1 / 48 / 96 kHz)."
    },
    ja: {
      "nav.allTools": "← ツール一覧へ",
      "nav.backHome": "ホームへ戻る",
      "unit.metric": "メートル (m)",
      "unit.imperial": "フィート (ft)",
      "card.available": "利用可能",
      "card.open": "計算機を開く →",
      "footer.tagline": "100% クライアントサイド · 音響エンジニアリング＆スタジオ計算ツール",

      "home.heroTitle": "音響エンジニアリング＆スタジオ計算ツール",
      "home.heroSub": "ルームモード、モニター配置、BPM時間換算、スピーカーケーブル規格、波長計算をブラウザ上で即座に解析します。",
      "home.t1.title": "ルームモードおよび定常波アナライザー",
      "home.t1.desc": "部屋の寸法から、軸方向・接線方向・斜め方向の室内共鳴、シュローダー周波数、および低周波の音圧節（ノード）を算出します。3Dモード分布図、周波数密集に関する警告、バス・トラップの設置推奨エリアも提示されます。",
      "home.t2.title": "RT60残響時間計算ツール",
      "home.t2.desc": "125 Hzから4 kHzまでのオクターブ帯域において、マルチバンドの残響減衰時間（セイビン式およびアイリング式）を推定します。壁・床・天井の各材料（独自の吸音率を設定可能）に加え、空気による減衰や音響パネルのシミュレーションを組み合わせて計算を行います。",
      "home.t3.title": "SBIRおよびモニターの配置",
      "home.t3.desc": "モニターやサブウーファーから壁までの距離に基づき、境界干渉による打ち消しやピークを算出します。6つの境界を用いた3Dモデリング、背面壁における境界干渉（LBIR）、2Dのインタラクティブな平面表示、そしてサブウーファーとのクロスオーバー設定に対応しています。",
      "home.t4.title": "BPMからmsおよびHzへ",
      "home.t4.desc": "プロジェクトのテンポを、ディレイ、リバーブのプリディレイ、LFO、サイドチェインのタイミングに合わせたミリ秒やヘルツの数値に変換します。タップテンポ機能、3/4拍子や6/8拍子への対応、視覚的・聴覚的なパルス表示、ワンクリックでのコピー機能も備えています。",
      "home.t5.title": "スピーカーケーブルのゲージ（AWG）",
      "home.t5.desc": "ケーブルの引き回し距離、RMS出力、およびインピーダンスに基づき、推奨される線径（ゲージ）と信号／電力損失を算出します。実効ダンピングファクター、OFC（無酸素銅）とCCA（銅被覆アルミニウム）の比較、および並列負荷（2Ω／4Ω／8Ω）についても考慮します。",
      "home.t6.title": "波長・周波数・位相ステーション",
      "home.t6.desc": "音波の物理的なサイズ（λ = c/f）およびその分割値（λ/2、λ/4）を、実寸大で可視化します。双方向変換、音名＋セント表記、位相オフセット（度数）、3:1の法則に対応するほか、DAW用サンプル値（44.1 / 48 / 96 kHz）も提示します。"
    }
  };

  function getLang() {
    const saved = localStorage.getItem(LANG_KEY);
    return SUPPORTED.includes(saved) ? saved : DEFAULT_LANG;
  }

  function t(key, lang = getLang()) {
    return (DICT[lang] && DICT[lang][key]) || DICT.en[key] || key;
  }

  /** Traduce con variables: tr("clave", { n: 3 }) reemplaza {n} en el texto. */
  function tr(key, vars, lang = getLang()) {
    const text = t(key, lang);
    if (!vars) return text;
    return text.replace(/\{(\w+)\}/g, (m, name) => (vars[name] !== undefined ? String(vars[name]) : m));
  }

  function apply(lang = getLang()) {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-i18n]").forEach(el => {
      const key = el.getAttribute("data-i18n");
      el.textContent = t(key, lang);
    });
    // Atributos traducibles: data-i18n-attr="placeholder:clave,title:otra"
    document.querySelectorAll("[data-i18n-attr]").forEach(el => {
      el.getAttribute("data-i18n-attr").split(",").forEach(pair => {
        const i = pair.indexOf(":");
        if (i > 0) el.setAttribute(pair.slice(0, i).trim(), t(pair.slice(i + 1).trim(), lang));
      });
    });
    document.querySelectorAll(".lang-btn").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.lang === lang);
    });
  }

  function setLang(lang) {
    if (!SUPPORTED.includes(lang)) return;
    localStorage.setItem(LANG_KEY, lang);
    apply(lang);
    window.dispatchEvent(new CustomEvent("waving:langchange", { detail: { lang } }));
  }

  function extend(extraByLang) {
    Object.keys(extraByLang).forEach(lang => {
      if (!DICT[lang]) DICT[lang] = {};
      Object.assign(DICT[lang], extraByLang[lang]);
    });
    apply();
  }

  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(".lang-btn").forEach(btn => {
      btn.addEventListener("click", () => setLang(btn.dataset.lang));
    });
    apply();
  });

  return { getLang, setLang, t, tr, extend, apply };
})();
