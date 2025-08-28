// PulsUI.js
// 2025-08-28

import { PulsCore } from './PulsCore.js';


/**
 * 管理 UI、使用者輸入和結果呈現。
 */
export class PulsUI {
    /** @type {import('chart.js').Chart | null} 入流與出流歷線圖的 Chart.js 實例。 */
    #flowChartInstance = null;
    /** @type {import('chart.js').Chart | null} 水位-出流關係圖的 Chart.js 實例。 */
    #hoChartInstance = null;
    /** @type {import('chart.js').Chart | null} 水位歷線圖的 Chart.js 實例。 */
    #levelChartInstance = null;
    /** @type {Array<object> | null} 最後一次成功演算的結果。 */
    #lastResults = null;
    /** @type {import('bootstrap').Modal | null} The Bootstrap Modal instance for download confirmation. */
    #downloadModal = null;

    /**
     * PulsUI 的建構函式。初始化時會取得所有必要的 DOM 元素。
     */
    constructor() {
        this.inflowEl = document.getElementById('inflow');
        this.curveEl = document.getElementById('curve');
        this.dtEl = document.getElementById('deltat');
        this.h0El = document.getElementById('h0');
        this.startDateEl = document.getElementById('startDate');
        this.runBtn = document.getElementById('runBtn');
        this.downloadChartsBtn = document.getElementById('downloadChartsBtn');
        this.downloadBtn = document.getElementById('downloadBtn');
        this.resetBtn = document.getElementById('resetBtn');
        this.resultTbody = document.getElementById('resultTable');
        this.flowCanvas = document.getElementById('chart');
        this.hoCanvas = document.getElementById('hoChart');
        this.levelCanvas = document.getElementById('levelChart');
        const downloadModalEl = document.getElementById('downloadConfirmModal');
        if (downloadModalEl) {
            this.#downloadModal = new bootstrap.Modal(downloadModalEl);
        }
    }

    /**
     * 初始化 UI，綁定事件並從 URL 參數載入資料執行。
     */
    initialize() {
        this.#bindEvents();
        this.#loadFromURLAndRun();
    }

    /**
     * @private
     * Sets the default value for the start date/time input to the current time, rounded down to the hour.
     */
    #setDefaultDateTime() {
        const now = new Date();
        now.setMinutes(0, 0, 0); // Round down to the nearest hour
        // Format to YYYY-MM-DDTHH:MM which is required by datetime-local
        const year = now.getFullYear();
        const month = (now.getMonth() + 1).toString().padStart(2, '0');
        const day = now.getDate().toString().padStart(2, '0');
        const hours = now.getHours().toString().padStart(2, '0');
        const minutes = now.getMinutes().toString().padStart(2, '0');
        this.startDateEl.value = `${year}-${month}-${day}T${hours}:${minutes}`;
    }

    /**
     * @private
     * Formats a Date object into a 'YYYY-MM-DD HH:mm' string.
     * @param {Date} date - The date to format.
     * @returns {string} The formatted date string.
     */
    #formatDate(date) {
        if (!date || isNaN(date.getTime())) return '';
        const y = date.getFullYear();
        const m = (date.getMonth() + 1).toString().padStart(2, '0');
        const d = date.getDate().toString().padStart(2, '0');
        const h = date.getHours().toString().padStart(2, '0');
        const min = date.getMinutes().toString().padStart(2, '0');
        return `${y}-${m}-${d} ${h}:${min}`;
    }

    /**
     * @private
     * 綁定 UI 元素的事件監聽器。
     */
    #bindEvents() {
        this.runBtn.addEventListener('click', () => this.#runCalculation());
        this.downloadChartsBtn.addEventListener('click', (e) => {
            e.preventDefault();
            this.#downloadCharts();
        });
        this.downloadBtn.addEventListener('click', (e) => {
            e.preventDefault();
            this.#downloadCSV();
        });
        this.resetBtn.addEventListener('click', () => this.#resetForm());
    }

    /**
     * @private
     * 檢查 URL 查詢參數，如果存在，則填入表單並執行演算。
     * 這使得使用者可以分享包含特定輸入的連結。
     */
    #loadFromURLAndRun() {
        const params = new URLSearchParams(window.location.search);
        if (params.has('inflow')) this.inflowEl.value = params.get('inflow');
        if (params.has('curve')) this.curveEl.value = params.get('curve');
        if (params.has('dt')) this.dtEl.value = params.get('dt');
        if (params.has('h0')) this.h0El.value = params.get('h0');
        if (params.has('startDate')) {
            this.startDateEl.value = params.get('startDate');
        } else {
            this.#setDefaultDateTime();
        }

        if (this.inflowEl.value && this.curveEl.value) {
            this.#runCalculation();
        }
    }

    /**
     * @private
     * 驗證使用者輸入並回傳結構化的資料。
     * 如果驗證失敗，會顯示警告訊息並回傳 null。
     * @returns {{inflow: number[], curveLines: string[][], dt: number, h0: number, startDate: Date} | null} 包含已驗證和解析的輸入物件，或在驗證失敗時回傳 null。
     */
    #validateAndGetInputs() {
        const inflow = this.inflowEl.value.split(/[,\n]+/).map(s => s.trim()).filter(Boolean).map(Number);
        if (inflow.some(isNaN)) {
            alert('入流歷線包含非數值。');
            return null;
        }
        if (inflow.length < 2) {
            alert('入流歷線至少需要 2 個時間點。');
            return null;
        }

        const curveLines = this.curveEl.value.trim().split('\n')
            .map(l => l.split(',').map(s => s.trim()))
            .filter(r => r.length === 3 && r.every(v => v !== ''));
        if (curveLines.length < 2) {
            alert('水位-庫容曲線至少需要 2 個資料點。');
            return null;
        }
        if (curveLines.flat().some(v => isNaN(Number(v)))) {
            alert('水位-庫容曲線包含非數值。');
            return null;
        }

        const dt = Number(this.dtEl.value);
        if (isNaN(dt) || dt <= 0) {
            alert('時間間隔 Δt 必須是正數。');
            return null;
        }

        const h0 = Number(this.h0El.value);
        if (isNaN(h0)) {
            alert('初始水位 H0 必須是數字。');
            return null;
        }

        const startDateValue = this.startDateEl.value;
        if (!startDateValue) {
            alert('請輸入起始日期時間');
            return null;
        }
        const startDate = new Date(startDateValue);
        if (isNaN(startDate.getTime())) {
            alert('起始日期時間格式無效');
            return null;
        }
        console.log("起始日期時間:",startDateValue, startDate)

        return { inflow, curveLines, dt, h0, startDate };
    }

    /**
     * @private
     * 從字串陣列建立並排序水位-庫容-出流曲線資料點。
     * @param {string[][]} lines - 從輸入框解析出的曲線資料行，每行格式為 [水位, 庫容, 出流]。
     * @returns {Array<{H: number, S: number, O: number}>} 排序後的水位-庫容-出流曲線點陣列。庫容會從百萬立方公尺轉換為立方公尺。
     */
    #buildCurve(lines) {
        return lines
            .map(r => ({ H: Number(r[0]), S: Number(r[1]) * 1e6, O: Number(r[2]) }))
            .sort((a, b) => a.H - b.H);
    }

    /**
     * @private
     * 執行演算的主流程。
     * 它會獲取並驗證輸入，呼叫 PulsCore 進行計算，然後將結果呈現出來。
     * 如果輸入無效，會清除先前的結果。
     */
    #runCalculation() {
        const inputs = this.#validateAndGetInputs();
        if (!inputs) {
            // If validation fails, clear previous results
            this.#renderResults(null, null, null);
            return;
        }

        const { inflow, curveLines, dt, h0, startDate } = inputs;

        try {
            const curvePts = this.#buildCurve(curveLines);
            const core = new PulsCore(curvePts, dt);
            const results = core.calculate(inflow, h0);

            this.#lastResults = results;
            this.#renderResults(results, startDate, dt);
        } catch (e) {
            console.error("Calculation Error:", e);
            alert(`演算失敗: ${e.message}`);
        }
    }

    /**
     * @private
     * 將演算結果呈現在表格和圖表中。
     * @param {Array<object> | null} results - 演算結果陣列，或 null 以清除畫面。
     * @param {Date | null} startDate - The start date for the time series.
     * @param {number | null} dt - The time step in seconds.
     */
    #renderResults(results, startDate, dt) {
        this.#renderTable(results, startDate, dt);
        this.#updateCharts(results, startDate, dt);
    }

    /**
     * @private
     * 將演算結果填入 HTML 表格中。
     * @param {Array<object> | null} results - 演算結果陣列。如果為 null，則清空表格。
     * @param {Date | null} startDate - The start date for the time series.
     * @param {number | null} dt - The time step in seconds.
     */
    #renderTable(results, startDate, dt) {
        this.resultTbody.innerHTML = '';
        if (!results) return;
        results.forEach(r => {
            const tr = document.createElement('tr');
            const time = startDate ? new Date(startDate.getTime() + r.t * dt * 1000) : r.t;
            const timeString = startDate ? this.#formatDate(time) : r.t;

            tr.innerHTML = `
                <td style="text-align:center">${timeString}</td>
                <td>${r.I.toFixed(2)}</td>
                <td>${r.H.toFixed(2)}</td>
                <td>${(r.S / 1e6).toFixed(6)}</td>
                <td>${r.O.toFixed(2)}</td>`;
            this.resultTbody.appendChild(tr);
        });
    }

    /**
     * @private
     * 使用 Chart.js 建立或更新圖表以視覺化呈現演算結果。
     * @param {Array<object> | null} results - 演算結果陣列。如果為 null，則銷毀現有圖表。
     * @param {Date | null} startDate - The start date for the time series.
     * @param {number | null} dt - The time step in seconds.
     */
    #updateCharts(results, startDate, dt) {
        if (this.#flowChartInstance) this.#flowChartInstance.destroy();
        if (this.#hoChartInstance) this.#hoChartInstance.destroy();
        if (this.#levelChartInstance) this.#levelChartInstance.destroy();
        this.#flowChartInstance = null;
        this.#hoChartInstance = null;
        this.#levelChartInstance = null;

        if (!results || results.length === 0) return;

        const labels = startDate
            ? results.map(r => new Date(startDate.getTime() + r.t * dt * 1000))
            : results.map(r => r.t);
       
        const inflowData = results.map(r => r.I);
        const outflowData = results.map(r => r.O);
        const levelData = results.map(r => r.H);
        const hoData = results.map(r => ({ x: r.H, y: r.O }));

        // 找出入流和出流中的最大流量，用於設定圖表 Y 軸範圍
        const maxFlow = Math.max(...inflowData, ...outflowData);

        // Find peak values for annotations
        const peakInflowResult = results.reduce((max, r) => r.I > max.I ? r : max, results[0]);
        const peakOutflowResult = results.reduce((max, r) => r.O > max.O ? r : max, results[0]);
        const peakHResult = results.reduce((max, r) => r.H > max.H ? r : max, results[0]);
        const minHResult = results.reduce((min, r) => r.H < min.H ? r : min, results[0]);

        try {
            this.#flowChartInstance = new Chart(this.flowCanvas, {
                type: 'line',
                data: {
                    labels: labels,
                    datasets: [
                        { label: '入流 (I)', data: inflowData, borderColor: '#999', borderDash: [4, 4], fill: false, tension: 0.1 },
                        { label: '出流 (O)', data: outflowData, borderColor: '#2b6cb0', backgroundColor: 'rgba(43, 108, 176, 0.1)', fill: true, tension: 0.1 }
                    ]
                },
                options: {
                    responsive: true, maintainAspectRatio: false,
                    plugins: {
                        title: {
                            display: true, text: '入流與出流歷線圖',
                            font: { size: 16, weight: 'bold' }
                        },
                        legend: { position: 'top' },
                        annotation: {
                            annotations: {
                                peakOutflowPoint: {
                                    type: 'point',
                                    xValue: startDate ? new Date(startDate.getTime() + peakOutflowResult.t * dt * 1000) : peakOutflowResult.t,
                                    yValue: peakOutflowResult.O,
                                    backgroundColor: 'rgba(220, 53, 69, 0.8)',
                                    radius: 5,
                                    borderColor: 'rgba(220, 53, 69, 1)',
                                    borderWidth: 2,
                                },
                                peakOutflowLabel: {
                                    type: 'label',
                                    xValue: startDate ? new Date(startDate.getTime() + peakOutflowResult.t * dt * 1000) : peakOutflowResult.t,
                                    yValue: peakOutflowResult.O,
                                    content: `最大出流: ${peakOutflowResult.O.toFixed(2)}`,
                                    font: { weight: 'bold' },
                                    color: 'rgba(220, 53, 69, 1)',
                                    yAdjust: -15,
                                },
                                peakInflowPoint: {
                                    type: 'point',
                                    xValue: startDate ? new Date(startDate.getTime() + peakInflowResult.t * dt * 1000) : peakInflowResult.t,
                                    yValue: peakInflowResult.I,
                                    backgroundColor: 'rgba(25, 135, 84, 0.8)',
                                    radius: 5,
                                    borderColor: 'rgba(25, 135, 84, 1)',
                                    borderWidth: 2,
                                },
                                peakInflowLabel: {
                                    type: 'label',
                                    xValue: startDate ? new Date(startDate.getTime() + peakInflowResult.t * dt * 1000) : peakInflowResult.t,
                                    yValue: peakInflowResult.I,
                                    content: `最大入流: ${peakInflowResult.I.toFixed(2)}`,
                                    font: { weight: 'bold' },
                                    color: 'rgba(25, 135, 84, 1)',
                                    yAdjust: -15, // 往下調整以避免與最大出流標籤重疊
                                },
                            }
                        }
                    },
                    scales: { 
                        x: {
                            type: 'time',
                            time: {
                                unit: 'hour',
                                tooltipFormat: 'yyyy-MM-dd HH:mm',
                                displayFormats: {
                                    hour: 'MM/dd HH:mm'
                                }
                            },
                            title: { display: true, text: '時間' }
                        },
                        y: { 
                            title: { display: true, text: '流量 (m³/s)' },
                            // 將 Y 軸最大值設定為最大流量(入流或出流)的 1.33 倍，並四捨五入至整數
                            max: Math.round(maxFlow * 1.33)
                        } 
                    }
                }
            });

            this.#hoChartInstance = new Chart(this.hoCanvas, {
                type: 'line',
                data: {
                    datasets: [{ label: '水位-出流關係', data: hoData, borderColor: '#e76f51', backgroundColor: 'rgba(231, 111, 81, 0.5)', showLine: true, tension: 0.1 }]
                },
                options: {
                    responsive: true, maintainAspectRatio: false,
                    plugins: {
                        title: {
                            display: true, text: '水位-出流關係圖 (H-O Curve)',
                            font: { size: 16, weight: 'bold' }
                        },
                        legend: { display: false },
                        annotation: {
                            annotations: {
                                peakHPoint: {
                                    type: 'point',
                                    xValue: peakHResult.H,
                                    yValue: peakHResult.O,
                                    backgroundColor: 'rgba(13, 110, 253, 0.8)',
                                    radius: 5,
                                    borderColor: 'rgba(13, 110, 253, 1)',
                                    borderWidth: 2,
                                },
                                peakHLabel: {
                                    type: 'label',
                                    xValue: peakHResult.H,
                                    yValue: peakHResult.O,
                                    content: `最高水位: ${peakHResult.H.toFixed(2)} m`,
                                    font: { weight: 'bold' },
                                    color: 'rgba(13, 110, 253, 1)',
                                    textAlign: 'right',
                                    xAdjust: -10,
                                    yAdjust: -15,
                                }
                            }
                        }
                    },
                    scales: { 
                        x: { 
                            type: 'linear', 
                            position: 'bottom', 
                            title: { display: true, text: '水位 H (m)' },
                            max: Math.round(peakHResult.H + (peakHResult.H - minHResult.H) * 0.33),
                            min: Math.floor(minHResult.H - (peakHResult.H - minHResult.H) * 0.1)
                        }, 
                        y: { 
                            title: { display: true, text: '出流 O (m³/s)' },
                            // 將 Y 軸最大值設定為最高流量的 1.33 倍，並四捨五入至整數，讓圖表更美觀
                            max: Math.round(peakOutflowResult.O * 1.33)
                        } 
                    }
                }
            });

            this.#levelChartInstance = new Chart(this.levelCanvas, {
                type: 'line',
                data: {
                    labels: labels,
                    datasets: [{
                        label: '水位 (H)',
                        data: levelData,
                        borderColor: '#20c997',
                        backgroundColor: 'rgba(32, 201, 151, 0.1)',
                        fill: true,
                        tension: 0.1
                    }]
                },
                options: {
                    responsive: true, maintainAspectRatio: false,
                    plugins: {
                        title: {
                            display: true, text: '水位歷線圖',
                            font: { size: 16, weight: 'bold' }
                        },
                        legend: { display: false },
                        annotation: {
                            annotations: {
                                peakHPoint: {
                                    type: 'point',
                                    xValue: startDate ? new Date(startDate.getTime() + peakHResult.t * dt * 1000) : peakHResult.t,
                                    yValue: peakHResult.H,
                                    backgroundColor: 'rgba(13, 110, 253, 0.8)',
                                    radius: 5,
                                },
                                peakHLabel: {
                                    type: 'label',
                                    xValue: startDate ? new Date(startDate.getTime() + peakHResult.t * dt * 1000) : peakHResult.t,
                                    yValue: peakHResult.H,
                                    content: `最高水位: ${peakHResult.H.toFixed(2)} m`,
                                    font: { weight: 'bold' },
                                    color: 'rgba(13, 110, 253, 1)',
                                    yAdjust: -15,
                                }
                            }
                        }
                    },
                    scales: { 
                        x: {
                            type: 'time',
                            time: {
                                unit: 'hour',
                                tooltipFormat: 'yyyy-MM-dd HH:mm',
                                displayFormats: {
                                    hour: 'MM/dd HH:mm'
                                }
                            },
                            title: { display: true, text: '時間' }
                        },
                        y: { 
                            title: { display: true, text: '水位 H (m)' },
                            // 將 Y 軸最大值設定為最高水位再加上 33% 的水位變化範圍，並四捨五入至整數
                            max: Math.round(peakHResult.H + (peakHResult.H - minHResult.H) * 0.33),
                            // 動態設定最小值，在圖表下方留出空間，並向下取整
                            min: Math.floor(minHResult.H - (peakHResult.H - minHResult.H) * 0.2 - 1)
                        } 
                    }
                }
            });
        } catch (e) {
            console.error("Chart.js Error:", e);
            alert(`繪製圖表時發生錯誤: ${e.message}`);
        }
    }

    /**
     * @private
     * 將最後的演算結果轉換為 CSV 格式並觸發下載。
     */
    #downloadCSV() {
        if (!this.#lastResults) {
            alert('請先執行演算');
            return;
        }
        const header = 't(hr),I(m3/s),H(m),S(10^6 m3),O(m3/s)\n';
        const csvRows = this.#lastResults.map(r =>
            `${r.t},${r.I.toFixed(6)},${r.H.toFixed(6)},${(r.S / 1e6).toFixed(6)},${r.O.toFixed(6)}`
        );
        const csv = header + csvRows.join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'puls_routing_result.csv';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    /**
     * @private
     * 觸發下載所有已產生的圖表為 PNG 圖片。
     */
    #downloadCharts() {
        if (!this.#flowChartInstance && !this.#hoChartInstance && !this.#levelChartInstance) {
            alert('請先執行演算以產生圖表');
            return;
        }

        // 輔助函式，用於下載單一圖表
        const downloadChart = (chartInstance, filename) => {
            if (!chartInstance) {
                return; // 如果圖表不存在則跳過
            }
            const url = chartInstance.toBase64Image();
            const link = document.createElement('a');
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        };

        downloadChart(this.#flowChartInstance, 'inflow-outflow-hydrograph.png');
        downloadChart(this.#levelChartInstance, 'water-level-hydrograph.png');
        downloadChart(this.#hoChartInstance, 'ho-curve.png');

        if (this.#downloadModal) {
            this.#downloadModal.show();
        } else {
            // Fallback in case the modal isn't found for some reason
            alert('圖表下載已完成，請檢查您的瀏覽器下載項目。');
        }

    }

    /**
     * @private
     * 將輸入欄位重設為預設值並重新執行演算。
     */
    #resetForm() {
        this.inflowEl.value = '0,100,300,600,400,200,80';
        this.curveEl.value = '100,5.0,0\n101,5.6,50\n102,6.3,120\n103,7.1,220\n104,8.0,350\n105,9.0,520';
        this.dtEl.value = 3600;
        this.h0El.value = 100;
        this.#setDefaultDateTime();
        this.#runCalculation();
    }
}