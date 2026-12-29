import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Pagination } from '../src/components/common/Pagination';

/** Visible page labels, in order (numbers and the ellipsis), ignoring screen-reader-only text. */
const pageLabels = (container: HTMLElement) =>
  [...container.querySelectorAll('.page-item')]
    .map((li) => {
      const copy = li.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('.visually-hidden').forEach((el) => el.remove());
      return copy.textContent?.trim() ?? '';
    })
    .filter((t) => /^\d+$|^…$/.test(t));

describe('Pagination', () => {
  it('renders nothing when there is only one page', () => {
    const { container } = render(<Pagination currentPage={1} totalPages={1} onPageChange={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows all pages when there are five or fewer', () => {
    const { container } = render(<Pagination currentPage={2} totalPages={4} onPageChange={() => {}} />);
    expect(pageLabels(container)).toEqual(['1', '2', '3', '4']);
  });

  it('shows a window around the current page with first, last and ellipses', () => {
    const { container } = render(<Pagination currentPage={10} totalPages={20} onPageChange={() => {}} />);
    expect(pageLabels(container)).toEqual(['1', '…', '8', '9', '10', '11', '12', '…', '20']);
  });

  it('keeps five pages visible at the end of the range', () => {
    const { container } = render(<Pagination currentPage={20} totalPages={20} onPageChange={() => {}} />);
    expect(pageLabels(container)).toEqual(['1', '…', '16', '17', '18', '19', '20']);
  });

  it('marks the current page as active', () => {
    const { container } = render(<Pagination currentPage={3} totalPages={5} onPageChange={() => {}} />);
    expect(container.querySelector('.page-item.active')?.textContent).toContain('3');
  });

  it('disables First and Previous on the first page, Next and Last on the last page', () => {
    const { container, rerender } = render(<Pagination currentPage={1} totalPages={5} onPageChange={() => {}} />);
    const items = () => [...container.querySelectorAll('.page-item')];
    expect(items()[0]).toHaveClass('disabled');
    expect(items()[1]).toHaveClass('disabled');
    expect(items().at(-1)).not.toHaveClass('disabled');

    rerender(<Pagination currentPage={5} totalPages={5} onPageChange={() => {}} />);
    expect(items()[0]).not.toHaveClass('disabled');
    expect(items().at(-1)).toHaveClass('disabled');
    expect(items().at(-2)).toHaveClass('disabled');
  });

  it('reports the page the user clicks', async () => {
    const onPageChange = vi.fn();
    render(<Pagination currentPage={10} totalPages={20} onPageChange={onPageChange} />);
    await userEvent.click(screen.getByText('11'));
    await userEvent.click(screen.getByText('20'));
    await userEvent.click(screen.getByText('Next'));
    await userEvent.click(screen.getByText('Previous'));
    await userEvent.click(screen.getByText('First'));
    expect(onPageChange.mock.calls.map((c) => c[0])).toEqual([11, 20, 11, 9, 1]);
  });
});
