/**
 * 登录验证脚本
 * 在所有需要登录保护的页面中引入此脚本
 */
(function() {
    // 登录页面路径,无需检查
    const LOGIN_PAGE = '/login.html';
    
    // 当前页面路径
    const currentPath = window.location.pathname;
    
    // 如果已经在登录页面,跳过检查
    if (currentPath.endsWith(LOGIN_PAGE)) {
        return;
    }
    
    // 动态获取API地址
    const currentHost = window.location.host;
    const currentProtocol = window.location.protocol;
    let apiBaseURL;
    if (currentHost.includes(':1111') || !currentHost.includes(':')) {
        apiBaseURL = `${currentProtocol}//${currentHost.split(':')[0]}:1111`;
    } else {
        apiBaseURL = `${currentProtocol}//${currentHost}`;
    }
    
    // 检查登录状态
    function checkAuth() {
        // 使用原生fetch检查登录状态
        fetch(`${apiBaseURL}/api/auth/me`, {
            method: 'GET',
            credentials: 'include', // 包含Cookie
            headers: {
                'Content-Type': 'application/json'
            }
        })
        .then(response => {
            if (response.status === 401) {
                // 未登录,跳转到登录页
                redirectToLogin();
                return;
            }
            return response.json();
        })
        .then(data => {
            if (data && !data.success) {
                // 验证失败,跳转到登录页
                redirectToLogin();
            }
            // 登录成功,继续加载页面
        })
        .catch(error => {
            console.error('登录验证失败:', error);
            // 发生错误,跳转到登录页
            redirectToLogin();
        });
    }
    
    function redirectToLogin() {
        // 保存当前页面URL,登录后可以返回
        const returnUrl = encodeURIComponent(window.location.href);
        window.location.href = `${LOGIN_PAGE}?return=${returnUrl}`;
    }
    
    // 页面加载时立即检查登录状态
    checkAuth();
})();
