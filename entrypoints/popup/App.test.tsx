import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from './App';

describe('popup App', () => {
  it('renders a side panel launcher', () => {
    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Workspace BatchFlow' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Open side panel' }),
    ).toBeInTheDocument();
  });

  it('handles missing side panel API without Chrome', async () => {
    render(<App />);

    await userEvent.click(
      screen.getByRole('button', { name: 'Open side panel' }),
    );

    expect(
      screen.getByText('Side panel API is not available in this environment.'),
    ).toBeInTheDocument();
  });
});
