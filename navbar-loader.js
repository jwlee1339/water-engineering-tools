/**
 * @file 此腳本負責在頁面加載後動態載入共用的導覽列，並根據當前頁面路徑自動標示對應的導覽連結為啟用狀態。
 */
document.addEventListener("DOMContentLoaded", function () {
    /**
     * 使用 Fetch API 異步獲取導覽列的 HTML 內容。
     * @param {string} 'navbar.html' - 共用導覽列的檔案路徑。
     */
    fetch('navbar.html')
        .then(response => {
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response.text();
        })
        .then(data => {
            // 將獲取到的 HTML 內容插入到預留位置中。
            const navbarPlaceholder = document.getElementById("navbar-placeholder");
            if (navbarPlaceholder) {
                navbarPlaceholder.innerHTML = data;

                // 設置導覽列中對應當前頁面的連結為 'active' 狀態。
                const currentPage = window.location.pathname.split("/").pop();
                const navLinks = navbarPlaceholder.querySelectorAll('.nav-link');
                navLinks.forEach(link => {
                    if (link.getAttribute('href') === currentPage) {
                        link.classList.add('active');
                        link.setAttribute('aria-current', 'page');
                    }
                });
            }
        })
        .catch(error => console.error('載入導覽列時發生錯誤:', error));
});