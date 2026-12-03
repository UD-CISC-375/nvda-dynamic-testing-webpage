import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { REGISTRY } from '../scenarios/registry';
import { CATEGORY_TITLES, Category } from '../scenarios/registry.data';

beforeEach(() => {
  window.location.hash = '#/compare';
});

afterEach(() => {
  window.location.hash = '';
  jest.useRealTimers();
});

test('compare route renders two labelled panels with all scenarios grouped by category and Working/Broken radios', () => {
  render(<App />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Compare two scenarios');
  expect(screen.getAllByTestId(/^compare-panel-/)).toHaveLength(2);
  expect(screen.queryByTestId('scenario-root')).not.toBeInTheDocument();

  const defaults = { A: 'disclosure-tabs', B: 'live-toast' } as const;
  const otherDefaults = { A: 'live-toast', B: 'disclosure-tabs' } as const;

  for (const name of ['A', 'B'] as const) {
    const panel = screen.getByRole('region', { name: `Panel ${name}` });
    const select = within(panel).getByLabelText('Scenario');
    const variants = within(within(panel).getByRole('group', { name: 'Variant' }));
    expect(variants.getAllByRole('radio')).toHaveLength(2);
    expect(variants.getByRole('radio', { name: 'Working' })).toBeChecked();
    expect(variants.getByRole('radio', { name: 'Broken' })).not.toBeChecked();

    expect(within(select).getAllByRole('option')).toHaveLength(REGISTRY.length);
    const groups = select.querySelectorAll('optgroup');
    expect(Array.from(groups).map((g) => g.label)).toEqual(
      (Object.keys(CATEGORY_TITLES) as Category[]).map((c) => CATEGORY_TITLES[c]),
    );
    for (const scenario of REGISTRY) {
      const option = within(select).getByRole('option', { name: scenario.title });
      expect(option).toHaveValue(scenario.id);
      if (scenario.id === otherDefaults[name]) {
        expect(option).toBeDisabled();
      } else {
        expect(option).not.toBeDisabled();
      }
    }
    expect(select).toHaveValue(defaults[name]);
  }
  expect(document.title).toBe('Compare: Tabs (accessible) vs Auto-dismissing toast (accessible) - NVDA test page');
});

test('selections update metadata, flaw note and title while preserving the other panel and blocking duplicates', () => {
  render(<App />);
  const a = within(screen.getByTestId('compare-panel-a'));
  const b = within(screen.getByTestId('compare-panel-b'));
  const message = b.getByRole('textbox', { name: 'Message' });
  fireEvent.change(message, { target: { value: 'Keep this draft' } });

  // Panel B's scenario is disabled in Panel A and cannot be picked there.
  expect(a.getByRole('option', { name: 'Auto-dismissing toast' })).toBeDisabled();
  fireEvent.change(a.getByLabelText('Scenario'), { target: { value: 'live-toast' } });
  expect(screen.getByTestId('compare-panel-a')).toHaveAttribute('data-scenario', 'disclosure-tabs');

  for (const scenario of REGISTRY.filter((entry) => entry.id !== 'live-toast')) {
    fireEvent.change(a.getByLabelText('Scenario'), { target: { value: scenario.id } });
    expect(b.getByRole('option', { name: scenario.title })).toBeDisabled();

    for (const variant of ['accessible', 'broken'] as const) {
      fireEvent.click(a.getByRole('radio', { name: variant === 'accessible' ? 'Working' : 'Broken' }));
      expect(a.getByRole('radio', { name: 'Broken' })).toHaveProperty('checked', variant === 'broken');
      expect(b.getByRole('radio', { name: 'Working' })).toBeChecked();
      expect(screen.getByTestId('compare-panel-a')).toHaveAttribute('data-scenario', scenario.id);
      expect(screen.getByTestId('compare-panel-a')).toHaveAttribute('data-variant', variant);
      if (variant === 'broken') {
        expect(screen.getByTestId('compare-panel-a')).toHaveTextContent(scenario.flaw);
      } else {
        expect(screen.getByTestId('compare-panel-a')).not.toHaveTextContent(scenario.flaw);
      }
      expect(document.title).toBe(`Compare: ${scenario.title} (${variant}) vs Auto-dismissing toast (accessible) - NVDA test page`);
      expect(b.getByRole('textbox', { name: 'Message' })).toBe(message);
      expect(message).toHaveValue('Keep this draft');
    }
  }
});

test('URL requesting the same scenario in both panels resolves panel B to a different scenario', () => {
  window.location.hash = '#/compare?a=disclosure-tabs&b=disclosure-tabs&va=broken&vb=accessible';
  const { unmount } = render(<App />);

  const panelA = screen.getByTestId('compare-panel-a');
  const panelB = screen.getByTestId('compare-panel-b');
  expect(panelA).toHaveAttribute('data-scenario', 'disclosure-tabs');
  expect(panelA).toHaveAttribute('data-variant', 'broken');
  expect(panelB).toHaveAttribute('data-scenario', 'live-toast');
  expect(panelB).toHaveAttribute('data-variant', 'accessible');
  expect(within(panelB).getByLabelText('Scenario')).toHaveValue('live-toast');
  expect(within(panelB).getByRole('option', { name: 'Tabs' })).toBeDisabled();
  unmount();

  window.location.hash = '#/compare?a=live-toast&b=live-toast';
  render(<App />);
  expect(screen.getByTestId('compare-panel-a')).toHaveAttribute('data-scenario', 'live-toast');
  expect(screen.getByTestId('compare-panel-b')).toHaveAttribute('data-scenario', 'disclosure-tabs');
});

test('labels, ARIA references and error-summary focus stay inside their panel', async () => {
  render(<App />);
  const a = within(screen.getByTestId('compare-panel-a'));
  const b = within(screen.getByTestId('compare-panel-b'));
  fireEvent.change(a.getByLabelText('Scenario'), { target: { value: 'forms-inline' } });
  fireEvent.change(b.getByLabelText('Scenario'), { target: { value: 'forms-summary' } });
  fireEvent.click(b.getByRole('button', { name: 'Submit' }));

  await waitFor(() => {
    expect(b.getByRole('group', { name: 'There are 2 problems with your submission' }))
      .toHaveAttribute('aria-labelledby', 'compare-b-summary-title');
    expect(b.getByRole('link', { name: 'Enter your name' })).toHaveAttribute('href', '#compare-b-summary-name');
  });
  fireEvent.click(b.getByRole('link', { name: 'Enter your name' }));
  expect(b.getByRole('textbox', { name: 'Name' })).toHaveFocus();
  const ids = Array.from(document.querySelectorAll('[id]')).map((node) => node.id);
  expect(new Set(ids).size).toBe(ids.length);
});

test('widgets have independent state and each reset remounts only its own panel', () => {
  render(<App />);
  const a = within(screen.getByTestId('compare-panel-a'));
  const b = within(screen.getByTestId('compare-panel-b'));
  fireEvent.change(b.getByLabelText('Scenario'), { target: { value: 'disclosure-accordion' } });

  fireEvent.click(a.getByRole('tab', { name: 'Security' }));
  expect(a.getByRole('tab', { name: 'Security' })).toHaveAttribute('aria-selected', 'true');
  fireEvent.click(b.getByRole('button', { name: 'What is NVDA?' }));
  expect(b.getByRole('button', { name: 'What is NVDA?' })).toHaveAttribute('aria-expanded', 'true');

  const accB = b.getByRole('button', { name: 'What is NVDA?' });
  const tabA = a.getByRole('tab', { name: 'Profile' });

  fireEvent.click(a.getByRole('button', { name: 'Reset panel A' }));
  expect(a.getByRole('tab', { name: 'Profile' })).not.toBe(tabA);
  expect(a.getByRole('tab', { name: 'Profile' })).toHaveAttribute('aria-selected', 'true');
  expect(b.getByRole('button', { name: 'What is NVDA?' })).toBe(accB);
  expect(accB).toHaveAttribute('aria-expanded', 'true');

  const resetTabA = a.getByRole('tab', { name: 'Profile' });
  fireEvent.click(b.getByRole('button', { name: 'Reset panel B' }));
  expect(b.getByRole('button', { name: 'What is NVDA?' })).not.toBe(accB);
  expect(b.getByRole('button', { name: 'What is NVDA?' })).toHaveAttribute('aria-expanded', 'false');
  expect(a.getByRole('tab', { name: 'Profile' })).toBe(resetTabA);
});

test('changing a scenario or variant remounts its widget', () => {
  render(<App />);
  const a = within(screen.getByTestId('compare-panel-a'));
  const b = within(screen.getByTestId('compare-panel-b'));
  fireEvent.change(b.getByLabelText('Scenario'), { target: { value: 'disclosure-accordion' } });

  fireEvent.click(a.getByRole('tab', { name: 'Security' }));
  fireEvent.click(a.getByRole('radio', { name: 'Broken' }));
  expect(a.getByTestId('tab-profile')).toHaveAttribute('data-active', 'true');
  fireEvent.click(a.getByTestId('tab-billing'));
  fireEvent.click(a.getByRole('radio', { name: 'Working' }));
  expect(a.getByRole('tab', { name: 'Profile' })).toHaveAttribute('aria-selected', 'true');

  fireEvent.change(a.getByLabelText('Scenario'), { target: { value: 'live-toast' } });
  fireEvent.change(a.getByRole('textbox'), { target: { value: 'Discard this draft' } });
  fireEvent.change(a.getByLabelText('Scenario'), { target: { value: 'disclosure-tabs' } });
  fireEvent.change(a.getByLabelText('Scenario'), { target: { value: 'live-toast' } });
  expect(a.getByRole('textbox')).toHaveValue('Hello!');
});

test('panels use default delays and resetting cancels only that panel’s pending update', () => {
  jest.useFakeTimers();
  window.location.hash = '#/compare?delay=0';
  render(<App />);
  const a = within(screen.getByTestId('compare-panel-a'));
  const b = within(screen.getByTestId('compare-panel-b'));
  fireEvent.change(a.getByLabelText('Scenario'), { target: { value: 'live-polite' } });
  fireEvent.change(b.getByLabelText('Scenario'), { target: { value: 'live-alert' } });

  fireEvent.click(a.getByRole('button', { name: 'Add to cart' }));
  fireEvent.click(b.getByRole('button', { name: 'Save changes' }));

  act(() => { jest.advanceTimersByTime(999); });
  expect(a.queryByTestId('status-text')).not.toBeInTheDocument();
  expect(b.queryByTestId('error-text')).not.toBeInTheDocument();

  fireEvent.click(a.getByRole('button', { name: 'Reset panel A' }));
  act(() => { jest.advanceTimersByTime(1); });
  expect(a.queryByTestId('status-text')).not.toBeInTheDocument();
  expect(b.getByTestId('error-text')).toHaveTextContent('Error: Could not save changes. Check your connection and try again.');
});
