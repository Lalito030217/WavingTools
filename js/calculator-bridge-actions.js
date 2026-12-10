/**
 * WavingTools - Acciones estándar desde calculadoras individuales hacia las estaciones.
 * Asume que las vistas de estaciones viven en la carpeta `stations/`.
 */
(function (window) {
  'use strict';

  const bridge = window.WavingBridge;
  if (!bridge) return;

  function sendRoomCalculatorToStation({
    length,
    width,
    height,
    dFront,
    dSide,
    dFloorCeil,
    meanAlpha,
    unit,
    tempC,
    toolName
  }) {
    return bridge.transferToStation({
      domain: 'room',
      meta: {
        ...(unit ? { unit } : {}),
        ...(tempC !== undefined ? { tempC } : {})
      },
      data: {
        ...(length !== undefined ? { length } : {}),
        ...(width !== undefined ? { width } : {}),
        ...(height !== undefined ? { height } : {}),
        ...(dFront !== undefined ? { dFront } : {}),
        ...(dSide !== undefined ? { dSide } : {}),
        ...(dFloorCeil !== undefined ? { dFloorCeil } : {}),
        ...(meanAlpha !== undefined ? { meanAlpha } : {}),
        lastTool: toolName || 'room-calculator'
      },
      addToReport: true,
      redirectUrl: '../stations/room.html'
    });
  }

  function sendTimeWaveCalculatorToStation({
    bpm,
    subdivision,
    freqHz,
    deltaDist,
    extraDelayMs,
    d1SourceMic,
    d2MicSpacing,
    unit,
    tempC,
    sampleRate,
    toolName
  }) {
    return bridge.transferToStation({
      domain: 'timeWave',
      meta: {
        ...(unit ? { unit } : {}),
        ...(tempC !== undefined ? { tempC } : {}),
        ...(sampleRate !== undefined ? { sampleRate } : {})
      },
      data: {
        ...(bpm !== undefined ? { bpm } : {}),
        ...(subdivision !== undefined ? { subdivision } : {}),
        ...(freqHz !== undefined ? { freqHz } : {}),
        ...(deltaDist !== undefined ? { deltaDist } : {}),
        ...(extraDelayMs !== undefined ? { extraDelayMs } : {}),
        ...(d1SourceMic !== undefined ? { d1SourceMic } : {}),
        ...(d2MicSpacing !== undefined ? { d2MicSpacing } : {}),
        lastTool: toolName || 'time-wave-calculator'
      },
      addToReport: true,
      redirectUrl: '../stations/time-wave.html'
    });
  }

  function sendSignalChainCalculatorToStation({
    cableLength,
    gaugeAwg,
    areaMm2,
    material,
    loadOhm,
    ampDf,
    powerWatts,
    unit,
    tempC,
    toolName
  }) {
    return bridge.transferToStation({
      domain: 'signalChain',
      meta: {
        ...(unit ? { unit } : {}),
        ...(tempC !== undefined ? { tempC } : {})
      },
      data: {
        ...(cableLength !== undefined ? { cableLength } : {}),
        ...(gaugeAwg !== undefined ? { gaugeAwg } : {}),
        ...(areaMm2 !== undefined ? { areaMm2 } : {}),
        ...(material !== undefined ? { material } : {}),
        ...(loadOhm !== undefined ? { loadOhm } : {}),
        ...(ampDf !== undefined ? { ampDf } : {}),
        ...(powerWatts !== undefined ? { powerWatts } : {}),
        lastTool: toolName || 'signal-chain-calculator'
      },
      addToReport: true,
      redirectUrl: '../stations/signal-chain.html'
    });
  }

  window.WavingCalculatorActions = {
    sendRoomCalculatorToStation,
    sendTimeWaveCalculatorToStation,
    sendSignalChainCalculatorToStation
  };
})(window);
