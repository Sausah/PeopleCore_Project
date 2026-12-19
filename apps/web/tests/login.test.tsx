import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import LoginPage from '@/app/login/page';

const mockPush = vi.fn();
const mockReplace = vi.fn();
const mockLogin = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: null,
    loading: false,
    login: mockLogin,
  }),
}));

describe('LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders all 5 seeded demo role buttons and sign-in form', () => {
    render(<LoginPage />);
    expect(screen.getByText('Sign in to PeopleCore')).toBeInTheDocument();
    expect(screen.getByText(/Admin \(Aarav Mehta\)/i)).toBeInTheDocument();
    expect(screen.getByText(/HR Officer \(Elena Rostova\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Manager \(Marcus Vance\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Payroll Specialist \(Priya Nair\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Employee \(Jordan Taylor\)/i)).toBeInTheDocument();
  });

  it('shows validation errors on invalid email and short password', async () => {
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText(/Work Email/i), { target: { value: 'bad-email' } });
    fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: /^Sign in$/i }));

    await waitFor(() => {
      expect(screen.getByText(/Valid email is required/i)).toBeInTheDocument();
      expect(screen.getByText(/at least 8 characters/i)).toBeInTheDocument();
    });
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('calls login when 1-click demo button is clicked', async () => {
    mockLogin.mockResolvedValueOnce(undefined);
    render(<LoginPage />);
    fireEvent.click(screen.getByText(/Admin \(Aarav Mehta\)/i));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith('admin@peoplecore.local', 'PeopleCore@Demo2026!');
    });
  });
});
