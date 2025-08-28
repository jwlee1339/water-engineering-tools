$(function () {
  // SCS 無因次單位歷線座標 (t/Tp vs q/qp)
  const scs_dimensionless_hydrograph = [
    { t_tp: 0.0, q_qp: 0.0 }, { t_tp: 0.1, q_qp: 0.03 }, { t_tp: 0.2, q_qp: 0.1 },
    { t_tp: 0.3, q_qp: 0.19 }, { t_tp: 0.4, q_qp: 0.31 }, { t_tp: 0.5, q_qp: 0.47 },
    { t_tp: 0.6, q_qp: 0.66 }, { t_tp: 0.7, q_qp: 0.82 }, { t_tp: 0.8, q_qp: 0.93 },
    { t_tp: 0.9, q_qp: 0.99 }, { t_tp: 1.0, q_qp: 1.0 }, { t_tp: 1.1, q_qp: 0.99 },
    { t_tp: 1.2, q_qp: 0.93 }, { t_tp: 1.3, q_qp: 0.86 }, { t_tp: 1.4, q_qp: 0.78 },
    { t_tp: 1.5, q_qp: 0.68 }, { t_tp: 1.6, q_qp: 0.56 }, { t_tp: 1.7, q_qp: 0.46 },
    { t_tp: 1.8, q_qp: 0.39 }, { t_tp: 1.9, q_qp: 0.33 }, { t_tp: 2.0, q_qp: 0.28 },
    { t_tp: 2.2, q_qp: 0.207 }, { t_tp: 2.4, q_qp: 0.147 }, { t_tp: 2.6, q_qp: 0.107 },
    { t_tp: 2.8, q_qp: 0.077 }, { t_tp: 3.0, q_qp: 0.055 }, { t_tp: 3.2, q_qp: 0.04 },
    { t_tp: 3.4, q_qp: 0.029 }, { t_tp: 3.6, q_qp: 0.021 }, { t_tp: 3.8, q_qp: 0.015 },
    { t_tp: 4.0, q_qp: 0.011 }, { t_tp: 4.5, q_qp: 0.005 }, { t_tp: 5.0, q_qp: 0.0 }
  ];

  // 假設降雨時間序列的間隔為 1 小時
  const RAINFALL_DURATION_HOURS = 1;

  // Tooltip 輔助函式
  function showTooltip(x, y, contents) {
    $('<div id="tooltip">' + contents + '</div>').css({
      position: 'absolute',
      display: 'none',
      top: y + 5,
      left: x + 15,
      border: '1px solid #fdd',
      padding: '4px',
      'background-color': '#fee',
      opacity: 0.9,
      'z-index': 100
    }).appendTo("body").fadeIn(200);
  }
  let previousPoint = null;

  /**
   * 從 UI 獲取並驗證使用者輸入
   * @returns {object|null} 包含 rainfall, area, tc 的物件，若輸入無效則回傳 null
   */
  function getInputs() {
    const rainfallStr = $('#rainfall').val();
    const area = parseFloat($('#area').val());
    const tc = parseFloat($('#tc').val());

    const rainfall = rainfallStr.split(',').map(r => parseFloat(r.trim()));

    if (isNaN(area) || isNaN(tc) || area <= 0 || tc <= 0 || rainfall.some(isNaN)) {
      alert("請輸入有效的數值。\n面積和集流時間必須大於 0。");
      return null;
    }

    return { rainfall, area, tc };
  }

  /**
   * 根據集水區特性計算 SCS 單位歷線
   * @param {number} area - 集水區面積 (km^2)
   * @param {number} tc - 集流時間 (hours)
   * @returns {Array<object>} 單位歷線，包含 {time, flow}
   */
  function calculateSCSUnitHydrograph(area, tc) {
    // 根據集流時間 tc 計算洪峰時間 tp (hours)
    const tp = 0.6 * tc;
    // 計算 1cm 降雨的洪峰流量 qp (m^3/s)
    const qp_1cm = (0.208 * area) / tp;
    // 轉換為 1mm 降雨的洪峰流量
    const qp_1mm = qp_1cm / 10;

    // 將無因次單位歷線轉換為特定集水區的單位歷線
    return scs_dimensionless_hydrograph.map(point => {
      return {
        time: point.t_tp * tp, // time in hours
        flow: point.q_qp * qp_1mm // flow in m^3/s for 1mm of rainfall
      };
    });
  }

  function interplate(scs_uh, t) {
    // 檢查t 是否合法
    if (t < scs_uh[0].time || t > scs_uh[scs_uh.length - 1].time) {
      return 0;
    }

    // 找到時間區間
    for (let i = 0; i < scs_uh.length; i++) {
      if (t > scs_uh[i].time && t <= scs_uh[i + 1].time) {
        // 找到了
        let x1 = scs_uh[i].time;
        let x2 = scs_uh[i + 1].time;
        let y1 = scs_uh[i].flow;
        let y2 = scs_uh[i + 1].flow
        // 內插流量
        let flow = y1 + (y2 - y1) * (t - x1) / (x2 - x1);
        return flow;
      }
    }
    return 0;
  }

  // 內插得到1小時單位歷線
  function GetUH(scs_uh, dt) {
    let uh = [];
    let time = 0;
    while (time <= scs_uh[scs_uh.length - 1].time) {
      // 內插流量
      let u = interplate(scs_uh, time);
      uh.push(u);
      time += dt;
    }
    return uh;
  }

  function convolution(rain, uh) {
    let runoff = Array(rain.length + uh.length - 1).fill(0);
    for (let i = 0; i < rain.length; i++) {
      for (let j = 0; j < uh.length; j++) {
        runoff[i + j] += rain[i] * uh[j];
      }
    }
    return runoff;
  }

  // 串列轉為繪圖用的物件
  function arrayToObject(runoff) {
    const values = [];
    for (let i = 0; i < runoff.length; i++) {
      values.push({
        time: i * RAINFALL_DURATION_HOURS,
        flow: runoff[i]
      });
    }
    return values;
  }

  /**
   * 將計算結果更新到圖表和表格中
   * @param {Array<object>} runoffHydrograph - 逕流歷線
   * @param {Array<object>} unitHydrograph - 單位歷線
   * @param {Array<number>} rainfall - 降雨序列
   */
  function displayResults(runoffHydrograph, unitHydrograph, rainfall) {
    // 準備逕流歷線資料
    const runoffPlotData = runoffHydrograph.map(p => [p.time, p.flow]);
    let table_html = '';
    runoffHydrograph.forEach(p => {
      const timeStep = p.time / RAINFALL_DURATION_HOURS;
      // 降雨只發生在歷線的初始階段
      const rainValue = (timeStep < rainfall.length) ? rainfall[timeStep] : 0;
      table_html += `<tr><td>${p.time.toFixed(2)}</td><td>${rainValue.toFixed(2)}</td><td>${p.flow.toFixed(2)}</td></tr>`;
    });

    // 計算最大流量以設定 Y 軸，並提供一個緩衝空間
    const maxRunoffFlow = runoffHydrograph.length > 0 ? Math.max(...runoffHydrograph.map(p => p.flow)) : 0;
    const yAxisMaxRunoff = maxRunoffFlow > 0 ? maxRunoffFlow * 1.33 : 10;
    const peakRunoffPoint = runoffHydrograph.find(p => p.flow === maxRunoffFlow);

    // 繪製逕流歷線圖
    $.plot('#chart', [runoffPlotData], {
      series: {
        lines: { show: true },
        points: { show: true }
      },
      xaxis: { axisLabel: "Time (hours)" },
      yaxis: { axisLabel: "Runoff (m^3/s)", max: yAxisMaxRunoff },
      grid: {
        hoverable: true,
        clickable: true
      },
      hooks: {
        draw: [function (plot, ctx) {
          if (peakRunoffPoint) {
            const offset = plot.pointOffset({ x: peakRunoffPoint.time, y: peakRunoffPoint.flow });
            const text = `Peak: ${peakRunoffPoint.flow.toFixed(2)}`;
            ctx.font = "bold 12px sans-serif";
            ctx.textAlign = "center";

            // 標註點
            ctx.beginPath();
            ctx.arc(offset.left, offset.top, 5, 0, 2 * Math.PI, false);
            ctx.fillStyle = "#dc3545"; // red
            ctx.fill();

            // 標註文字
            ctx.fillStyle = "black";
            ctx.fillText(text, offset.left, offset.top - 10);
          }
        }]
      }
    });

    // 計算單位歷線最大流量
    const maxUnitFlow = unitHydrograph.length > 0 ? Math.max(...unitHydrograph.map(p => p.flow)) : 0;
    const yAxisMaxUnit = maxUnitFlow > 0 ? maxUnitFlow * 1.33 : 0.1;
    const peakUnitPoint = unitHydrograph.find(p => p.flow === maxUnitFlow);

    // 準備並繪製單位歷線圖
    const unitPlotData = unitHydrograph.map(p => [p.time, p.flow]);
    $.plot('#unit-hydrograph-chart', [unitPlotData], {
      series: {
        lines: { show: true, color: '#28a745' },
        points: { show: true, color: '#28a745' }
      },
      xaxis: { axisLabel: "Time (hours)" },
      yaxis: { axisLabel: "Flow (m^3/s / mm)", max: yAxisMaxUnit },
      grid: { hoverable: true },
      hooks: {
        draw: [function (plot, ctx) {
          if (peakUnitPoint) {
            const offset = plot.pointOffset({ x: peakUnitPoint.time, y: peakUnitPoint.flow });
            const text = `Peak: ${peakUnitPoint.flow.toFixed(2)}`;
            ctx.font = "bold 12px sans-serif";
            ctx.textAlign = "center";

            ctx.beginPath();
            ctx.arc(offset.left, offset.top, 5, 0, 2 * Math.PI, false);
            ctx.fillStyle = "#208f3a"; // darker green
            ctx.fill();

            ctx.fillStyle = "black";
            ctx.fillText(text, offset.left, offset.top - 10);
          }
        }]
      }
    });

    // 更新資料表格
    $('#hydrograph-data').html(table_html);

    // --- Tooltip 功能 ---
    // 解除先前的綁定，避免重複觸發
    $("#chart, #unit-hydrograph-chart").unbind("plothover");

    // 綁定 plothover 事件以顯示 tooltip
    const hoverHandler = function (event, pos, item) {
      if (item) {
        if (previousPoint !== item.dataIndex) {
          previousPoint = item.dataIndex;
          $("#tooltip").remove();
          const x = item.datapoint[0].toFixed(2);
          const y = item.datapoint[1].toFixed(2);

          let contents = '';
          if (event.currentTarget.id === 'chart') {
            contents = `時間: ${x} hr<br>逕流: ${y} m³/s`;
          } else {
            contents = `時間: ${x} hr<br>流量: ${y} m³/s / mm`;
          }
          showTooltip(item.pageX, item.pageY, contents);
        }
      } else {
        $("#tooltip").remove();
        previousPoint = null;
      }
    };
    $("#chart, #unit-hydrograph-chart").bind("plothover", hoverHandler);
  }

  // 主執行程式
  $('#calculate').on('click', function () {
    // 1. 獲取並驗證輸入
    const inputs = getInputs();
    if (!inputs) return;

    // 2. 計算單位歷線
    const raw_unitHydrograph = calculateSCSUnitHydrograph(inputs.area, inputs.tc);
    const uh = GetUH(raw_unitHydrograph, RAINFALL_DURATION_HOURS);
    console.log(uh)

    // 3. 執行摺合積分，計算逕流歷線
    const runoff = convolution(inputs.rainfall, uh);
    console.log(runoff)
    // 轉換格式 繪圖用
    const uh_object = arrayToObject(uh);
    const runoff_object = arrayToObject(runoff);
    // 4. 顯示結果
    displayResults(runoff_object, raw_unitHydrograph, inputs.rainfall);
  });
});