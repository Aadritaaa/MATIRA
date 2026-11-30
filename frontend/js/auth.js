/**
 * MATIRA Authentication Helper (Developer 1)
 */
const Auth = {
    TOKEN_KEY: 'matira_token',
    USER_KEY: 'matira_user',

    /**
     * Get logged-in user from localStorage
     */
    getUser() {
        try {
            const raw = localStorage.getItem(this.USER_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch (e) {
            return null;
        }
    },

    /**
     * Get stored JWT token
     */
    getToken() {
        return localStorage.getItem(this.TOKEN_KEY);
    },

    /**
     * Check if user is logged in
     */
    isLoggedIn() {
        return !!this.getToken() && !!this.getUser();
    },

    /**
     * Save authentication session
     */
    setSession(token, user) {
        localStorage.setItem(this.TOKEN_KEY, token);
        localStorage.setItem(this.USER_KEY, JSON.stringify(user));
    },

    /**
     * Clear session and logout
     */
    logout() {
        localStorage.removeItem(this.TOKEN_KEY);
        localStorage.removeItem(this.USER_KEY);
        window.location.href = '/pages/login.html';
    },

    /**
     * Fetch latest profile from backend
     */
    async fetchProfile() {
        try {
            const res = await API.get('/auth/me');
            if (res.success && res.user) {
                localStorage.setItem(this.USER_KEY, JSON.stringify(res.user));
                return res.user;
            }
        } catch (error) {
            console.error('Failed to fetch profile:', error.message);
            if (error.status === 401) {
                this.logout();
            }
        }
        return null;
    },

    /**
     * Dashboard page for each role (buyer dashboard is added with Person 2's module)
     */
    homeFor(role) {
        if (role === 'farmer') return '/pages/seller-dashboard.html';
        if (role === 'admin') return '/pages/admin-dashboard.html';
        if (role === 'buyer') return this.BUYER_HOME;
        return '/pages/index.html';
    },

    // Person 2's buyer dashboard. Until that page is merged, buyers fall back to the home page.
    BUYER_HOME: '/pages/buyer-dashboard.html',

    /**
     * Like homeFor, but checks the buyer dashboard really exists first
     */
    async resolveHome(role) {
        const url = this.homeFor(role);
        if (url !== this.BUYER_HOME) return url;
        try {
            const res = await fetch(url, { method: 'HEAD' });
            return res.ok ? url : '/pages/index.html';
        } catch (e) {
            return '/pages/index.html';
        }
    },

    async goHome(role) {
        window.location.href = await this.resolveHome(role);
    },

    /**
     * Client-side route guard
     */
    async requireAuth(requiredRole = null) {
        if (!this.isLoggedIn()) {
            window.location.href = '/pages/login.html';
            return null;
        }

        const user = await this.fetchProfile() || this.getUser();
        if (!user) {
            this.logout();
            return null;
        }

        if (requiredRole && user.role !== requiredRole) {
            alert(`Access restricted to ${requiredRole}s.`);
            await this.goHome(user.role);
            return null;
        }

        return user;
    }
};

// Initialize form event listeners if present on the page
document.addEventListener('DOMContentLoaded', () => {
    // Populate 64 Districts dropdown if present
    if (typeof Districts !== 'undefined' && document.getElementById('district')) {
        Districts.populateDropdown('district', '', '-- Select District --');
    }

    // 1. Handle Registration Form
    const registerForm = document.getElementById('registerForm');
    if (registerForm) {
        const errorAlert = document.getElementById('registerError');
        const submitBtn = registerForm.querySelector('button[type="submit"]');

        registerForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (errorAlert) errorAlert.style.display = 'none';

            const full_name = document.getElementById('full_name').value.trim();
            const phone = document.getElementById('phone').value.trim();
            const email = document.getElementById('email').value.trim();
            const password = document.getElementById('password').value;
            const confirm_password = document.getElementById('confirm_password')?.value;
            const district = document.getElementById('district').value.trim();
            const role = document.querySelector('input[name="role"]:checked')?.value || 'farmer';

            if (!full_name || !phone || !password || !district) {
                showError(errorAlert, 'Please fill in all required fields.');
                return;
            }

            // Password confirmation validation
            if (confirm_password !== undefined && password !== confirm_password) {
                const mismatchMsg = typeof i18n !== 'undefined' 
                    ? i18n.t('auth.passwords_mismatch', 'Passwords do not match.') 
                    : 'Passwords do not match.';
                showError(errorAlert, mismatchMsg);
                return;
            }

            if (password.length < 6) {
                showError(errorAlert, 'Password must be at least 6 characters long.');
                return;
            }

            try {
                if (submitBtn) {
                    submitBtn.disabled = true;
                    submitBtn.textContent = 'Creating Account...';
                }

                const res = await API.post('/auth/register', {
                    full_name,
                    phone,
                    email: email || null,
                    password,
                    role,
                    district
                });

                if (res.success && res.token) {
                    Auth.setSession(res.token, res.user);
                    await Auth.goHome(res.user.role);
                }
            } catch (err) {
                showError(errorAlert, err.message);
            } finally {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = typeof i18n !== 'undefined' 
                        ? i18n.t('auth.create_btn', 'Create Account') 
                        : 'Create Account';
                }
            }
        });
    }

    // 2. Handle Login Form
    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
        const errorAlert = document.getElementById('loginError');
        const submitBtn = loginForm.querySelector('button[type="submit"]');

        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (errorAlert) errorAlert.style.display = 'none';

            const identifier = document.getElementById('identifier').value.trim();
            const password = document.getElementById('password').value;

            if (!identifier || !password) {
                showError(errorAlert, 'Please enter your phone number/email and password.');
                return;
            }

            try {
                if (submitBtn) {
                    submitBtn.disabled = true;
                    submitBtn.textContent = 'Signing in...';
                }

                const res = await API.post('/auth/login', {
                    identifier,
                    password
                });

                if (res.success && res.token) {
                    Auth.setSession(res.token, res.user);
                    await Auth.goHome(res.user.role);
                }
            } catch (err) {
                showError(errorAlert, err.message);
            } finally {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = typeof i18n !== 'undefined' 
                        ? i18n.t('auth.signin_btn', 'Sign In') 
                        : 'Sign In';
                }
            }
        });
    }

    function showError(alertElement, message) {
        if (alertElement) {
            alertElement.textContent = message;
            alertElement.style.display = 'block';
        } else {
            alert(message);
        }
    }
});
