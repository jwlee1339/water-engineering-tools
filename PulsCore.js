// PulsCore.js
// 2025-08-28

/**
 * 封裝 Puls 演算法的核心計算邏輯。
 */
export class PulsCore {
    /** @type {Array<{H: number, S: number, O: number}>} 水位-庫容-出流關係曲線的資料點陣列。 */
    #curvePts;
    /** @type {number} 演算時距（秒）。 */
    #dt;

    /**
     * PulsCore 的建構函式。
     * @param {Array<{H: number, S: number, O: number}>} curvePts - 水位-庫容-出流關係曲線的資料點陣列，需已按水位排序。
     * @param {number} dt - 演算時距（秒）。
     */
    constructor(curvePts, dt) {
        this.#curvePts = curvePts;
        this.#dt = dt;
    }

    /**
     * @private
     * 在兩個點之間進行線性內插。
     * @param {number} x0 - 第一點的 x 座標。
     * @param {number} y0 - 第一點的 y 座標。
     * @param {number} x1 - 第二點的 x 座標。
     * @param {number} y1 - 第二點的 y 座標。
     * @param {number} x - 欲內插的 x 值。
     * @returns {number} 內插後的 y 值。
     */
    #linearInterp(x0, y0, x1, y1, x) {
        if (x1 === x0) return y0;
        return y0 + (x - x0) * (y1 - y0) / (x1 - x0);
    }

    /**
     * @private
     * 根據給定的水位 (H)，從水位-庫容-出流曲線中內插計算出對應的庫容 (S) 和出流量 (O)。
     * @param {number} H - 水位。
     * @returns {{S: number, O: number}} 包含庫容 (S) 和出流量 (O) 的物件。
     */
    #get_S_O_by_H(H) {
        const pts = this.#curvePts;
        if (H <= pts[0].H) return { S: pts[0].S, O: pts[0].O };
        if (H >= pts[pts.length - 1].H) return { S: pts[pts.length - 1].S, O: pts[pts.length - 1].O };
        for (let i = 0; i < pts.length - 1; i++) {
            const a = pts[i], b = pts[i + 1];
            if (H >= a.H && H <= b.H) {
                const S = this.#linearInterp(a.H, a.S, b.H, b.S, H);
                const O = this.#linearInterp(a.H, a.O, b.H, b.O, H);
                return { S, O };
            }
        }
        return { S: pts[pts.length - 1].S, O: pts[pts.length - 1].O };
    }

    /**
     * @private
     * 計算 Puls 方程式中的 `(2S/dt) + O` 項。
     * @param {number} H - 水位。
     * @returns {number} 計算結果 `X`。
     */
    #X_of_H(H) {
        const so = this.#get_S_O_by_H(H);
        return (2 * so.S / this.#dt) + so.O;
    }

    /**
     * @private
     * 使用二分法 (bisection method) 尋找給定 `X` 值所對應的水位 `H`。
     * @param {number} Xtarget - 目標 `X` 值，即 `(2S/dt) + O`。
     * @param {number} [tolH=1e-6] - 水位 `H` 的容許誤差。
     * @param {number} [maxIter=60] - 最大迭代次數。
     * @returns {number} 計算出的水位 `H`。
     */
    #find_H_for_X_bisect(Xtarget, tolH = 1e-6, maxIter = 60) {
        // 1. 設定初始搜尋區間 [a, b]，即關係曲線的最低和最高水位。
        const Hmin = this.#curvePts[0].H;
        const Hmax = this.#curvePts[this.#curvePts.length - 1].H;

        // 2. 計算搜尋區間邊界點的函數值 f(H) = X(H) - Xtarget。
        //    我們的目標是找到 f(H) = 0 的根。
        let fmin = this.#X_of_H(Hmin) - Xtarget;
        let fmax = this.#X_of_H(Hmax) - Xtarget;

        // 3. 處理邊界情況，這也是一種優化和保護機制。
        // 如果目標值恰好落在邊界上，直接回傳。
        if (Math.abs(fmin) < 1e-12) return Hmin;
        if (Math.abs(fmax) < 1e-12) return Hmax;

        // 如果目標值超出了函數的自然值域，直接回傳最接近的邊界。
        // 這在物理上對應：水位不會低於最低點，或水位不會高於最高點（滿溢）。
        if (fmin > 0) return Hmin;
        if (fmax < 0) return Hmax;

        // 4. 初始化二分法所需的變數。
        // a, b 是當前搜尋區間的下限和上限。
        // fa 是下限 a 對應的函數值。
        let a = Hmin, b = Hmax, fa = fmin;

        // 5. 執行二分法迭代。
        for (let iter = 0; iter < maxIter; iter++) {
            // 計算區間的中點 m。
            const m = 0.5 * (a + b);
            // 計算中點 m 對應的函數值 fm。
            const fm = this.#X_of_H(m) - Xtarget;

            // 檢查是否滿足收斂條件。
            // 條件一：函數值 fm 已足夠接近 0。
            // 條件二：搜尋區間的寬度已小於容許誤差 tolH。
            if (Math.abs(fm) <= 1e-8 || (b - a) / 2 < tolH) {
                return m; // 找到足夠精確的解，回傳。
            }

            // 根據勘根定理，縮小搜尋區間。
            // 如果 fa 和 fm 異號（一正一負），表示根落在 [a, m] 之間。
            if (fa * fm <= 0) {
                b = m; // 將搜尋區間的上限縮小為 m。
            } else {
                a = m; // 否則根落在 [m, b] 之間，將下限提升為 m。
                fa = fm; // 同時更新下限對應的函數值。
            }
        }
        // 如果達到最大迭代次數仍未收斂（在正常情況下極少發生），回傳當前區間的中點作為最佳近似解。
        return 0.5 * (a + b);
    }

    /**
     * 執行 Puls 演算。這是此類別的主要進入點。
     * 它會根據輸入的入流歷線和初始條件，逐步計算每個時間點的水庫水位、庫容和出流量。
     * @param {number[]} inflow - 入流歷線陣列。
     * @param {number} H0 - 初始水位。
     * @returns {Array<{t: number, I: number, H: number, S: number, O: number}>} 包含每個時間步計算結果的陣列。
     */
    calculate(inflow, H0) {
        // 計算總演算時段數。
        const N = inflow.length - 1;
        const results = [];

        // 根據初始水位 H0，取得初始的庫容 S0 和出流量 O0。
        const so0 = this.#get_S_O_by_H(H0);
        let S_prev = so0.S;
        let O_prev = so0.O;

        // 將初始狀態 (t=0) 加入結果陣列。
        results.push({ t: 0, I: inflow[0], H: H0, S: S_prev, O: O_prev });

        // 開始逐時段演算，從時間步 k=1 到 N。
        for (let k = 1; k <= N; k++) {
            const I_prev = inflow[k - 1];
            const I_curr = inflow[k];

            // Puls 方程式: (I_prev + I_curr) + (2*S_prev/dt - O_prev) = (2*Sk/dt + Ok)
            // 計算方程式的左側項，其值等於右側項。我們稱之為 X2。
            const X2 = (2 * S_prev / this.#dt) + I_prev + I_curr - O_prev;

            // 演算法的核心步驟：
            // 使用二分法求解，找出能滿足 (2*Sk/dt + Ok) = X2 的新水位 Hk。
            const Hk = this.#find_H_for_X_bisect(X2);
            // 根據求得的新水位 Hk，取得對應的新庫容 Sk 和新出流量 Ok。
            const { S: Sk, O: Ok } = this.#get_S_O_by_H(Hk);

            // 將目前時間步 k 的計算結果加入陣列。
            results.push({ t: k, I: I_curr, H: Hk, S: Sk, O: Ok });

            // 更新前一時段的庫容和出流量，為下一個時間步的計算做準備。
            S_prev = Sk;
            O_prev = Ok;
        }
        return results;
    }
}