import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CustomerSearch } from '../src/components/orderEntry/CustomerSearch';
import { listRecords } from '../src/api/tableApi';

vi.mock('../src/api/tableApi', () => ({ listRecords: vi.fn() }));
const mockList = vi.mocked(listRecords);

const page = (data: Record<string, string>[]) => ({ data, total: data.length, page: 1, limit: 10, totalPages: 1 });
const customers = [
  { CUSTOMERID: 'ALFKI', COMPANYNAME: 'Alfreds Futterkiste', CONTACTNAME: 'Maria Anders', CITY: 'Berlin', COUNTRY: 'Germany', PHONE: '030-0074321' },
  { CUSTOMERID: 'ANATR', COMPANYNAME: 'Ana Trujillo Emparedados', CONTACTNAME: 'Ana Trujillo', CITY: 'México D.F.', COUNTRY: 'Mexico', PHONE: '' },
];

beforeEach(() => {
  mockList.mockReset();
});

const input = () => screen.getByRole('searchbox', { name: 'Customer search' });

describe('CustomerSearch', () => {
  it('searches customers as the user types, after a short pause', async () => {
    mockList.mockResolvedValue(page(customers));
    render(<CustomerSearch onSelect={() => {}} />);
    await userEvent.type(input(), 'an');

    expect(await screen.findByText('Alfreds Futterkiste')).toBeInTheDocument();
    expect(screen.getByText('Maria Anders · Berlin · Germany · 030-0074321')).toBeInTheDocument();
    // Typing two characters quickly makes one request, for the final text
    expect(mockList).toHaveBeenCalledOnce();
    expect(mockList).toHaveBeenCalledWith('customers', { q: 'an', limit: 10, sort: 'COMPANYNAME' });
  });

  it('does not search for blank input', async () => {
    render(<CustomerSearch onSelect={() => {}} />);
    await userEvent.type(input(), '   ');
    await new Promise((r) => setTimeout(r, 300));
    expect(mockList).not.toHaveBeenCalled();
  });

  it('says when no customers match', async () => {
    mockList.mockResolvedValue(page([]));
    render(<CustomerSearch onSelect={() => {}} />);
    await userEvent.type(input(), 'zzz');
    expect(await screen.findByText('No customers match "zzz"')).toBeInTheDocument();
  });

  it('selects a customer on click and clears the search', async () => {
    mockList.mockResolvedValue(page(customers));
    const onSelect = vi.fn();
    render(<CustomerSearch onSelect={onSelect} />);
    await userEvent.type(input(), 'ana');
    await userEvent.click(await screen.findByText('Ana Trujillo Emparedados'));

    expect(onSelect).toHaveBeenCalledWith('ANATR');
    expect(input()).toHaveValue('');
    expect(screen.queryByText('Alfreds Futterkiste')).not.toBeInTheDocument();
  });

  it('supports keyboard selection with the arrow keys and Enter', async () => {
    mockList.mockResolvedValue(page(customers));
    const onSelect = vi.fn();
    render(<CustomerSearch onSelect={onSelect} />);
    await userEvent.type(input(), 'a');
    await screen.findByText('Alfreds Futterkiste');

    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}{ArrowDown}{Enter}');
    expect(onSelect).toHaveBeenCalledWith('ANATR');
  });

  it('closes the list on Escape', async () => {
    mockList.mockResolvedValue(page(customers));
    render(<CustomerSearch onSelect={() => {}} />);
    await userEvent.type(input(), 'a');
    await screen.findByText('Alfreds Futterkiste');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByText('Alfreds Futterkiste')).not.toBeInTheDocument();
  });

  it('shows the API error message', async () => {
    mockList.mockRejectedValue(new Error('Session expired, please log in again'));
    render(<CustomerSearch onSelect={() => {}} />);
    await userEvent.type(input(), 'a');
    expect(await screen.findByText('Session expired, please log in again')).toBeInTheDocument();
  });

  it('ignores a slow earlier response that arrives after a newer one', async () => {
    let resolveSlow!: (v: ReturnType<typeof page>) => void;
    mockList
      .mockImplementationOnce(() => new Promise((r) => (resolveSlow = r)))
      .mockResolvedValueOnce(page([customers[1]]));
    render(<CustomerSearch onSelect={() => {}} />);

    await userEvent.type(input(), 'a');
    await waitFor(() => expect(mockList).toHaveBeenCalledTimes(1));
    await userEvent.type(input(), 'n');
    expect(await screen.findByText('Ana Trujillo Emparedados')).toBeInTheDocument();

    resolveSlow(page([customers[0]]));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText('Alfreds Futterkiste')).not.toBeInTheDocument();
  });

  it('clears the search with the Clear button', async () => {
    render(<CustomerSearch onSelect={() => {}} />);
    await userEvent.type(input(), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(input()).toHaveValue('');
  });
});
