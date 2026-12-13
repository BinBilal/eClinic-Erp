import { ApiClientError } from '../../core/api/apiClient';

export interface LoginFieldErrors {
  emailError?: string;
  passwordError?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateLoginFields(email: string, password: string): LoginFieldErrors {
  const errors: LoginFieldErrors = {};
  const trimmedEmail = email.trim();

  if (!trimmedEmail) {
    errors.emailError = 'Please enter your email address.';
  } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
    errors.emailError = 'Please enter a valid email address.';
  }

  if (!password) {
    errors.passwordError = 'Please enter your password.';
  }

  return errors;
}

export function mapLoginErrorMessage(err: unknown): string {
  if (err instanceof ApiClientError) {
    if (err.code === 'api.unconfigured') {
      return 'Backend API base URL is not configured (VITE_API_BASE_URL). Please configure VITE_API_BASE_URL in frontend/.env.local and restart the frontend.';
    }

    if (
      err.code === 'api.network_error' ||
      err.status === 0 ||
      err.status >= 500
    ) {
      return 'Unable to connect to the server. Please try again later.';
    }

    if (
      err.status === 401 ||
      err.status === 400 ||
      err.code === 'auth.invalid_credentials'
    ) {
      return 'Incorrect email or password. Please check your credentials and try again.';
    }

    return err.message || 'Unable to sign in. Please try again.';
  }

  return 'Unable to connect to the server. Please try again later.';
}
