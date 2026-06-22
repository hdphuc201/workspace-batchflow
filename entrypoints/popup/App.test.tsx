import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';

describe('popup App', () => {
  it('renders the scaffold heading and status message', () => {
    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Workspace BatchFlow' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Extension foundation is ready.'),
    ).toBeInTheDocument();
  });
});
