import { useState, useEffect, useCallback } from 'react';
import { Layout } from './components/common/Layout';
import { LoadingSpinner } from './components/common/LoadingSpinner';
import { Alert } from './components/common/Alert';
import { LoginForm } from './components/LoginForm';
import { MainMenu } from './components/MainMenu';
import { TableMaintenance } from './components/maintenance/TableMaintenance';
import { OrderEntry } from './components/orderEntry/OrderEntry';
import { CustomerInquiry } from './components/inquiry/CustomerInquiry';
import { ProductInquiry } from './components/inquiry/ProductInquiry';
import { TableMeta } from './types/meta';
import * as authApi from './api/authApi';
import { getTableMeta } from './api/tableApi';
import { getErrorMessage, setUnauthorizedHandler } from './api/http';

export type Screen =
  | { kind: 'menu' }
  | { kind: 'table'; key: string }
  | { kind: 'orderEntry'; customerId?: string }
  | { kind: 'customerInquiry'; customerId?: string }
  | { kind: 'productInquiry' };

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [username, setUsername] = useState<string | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [tables, setTables] = useState<TableMeta[] | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>({ kind: 'menu' });

  // Check if user already has a valid session on mount
  useEffect(() => {
    authApi.getMe().then((user) => {
      if (user) setUsername(user.username);
      setAuthChecked(true);
    });
  }, []);

  // Any 401 (session expired / server restarted) forces a re-login
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUsername(null);
      setTables(null);
      setScreen({ kind: 'menu' });
    });
  }, []);

  // Load the table registry once signed in — it drives every maintenance screen
  const loadMeta = useCallback(async () => {
    setMetaError(null);
    try {
      setTables(await getTableMeta());
    } catch (error) {
      setMetaError(getErrorMessage(error));
    }
  }, []);

  useEffect(() => {
    if (username) loadMeta();
  }, [username, loadMeta]);

  const handleLogin = async (user: string, password: string) => {
    setLoginError(null);
    try {
      const result = await authApi.login(user, password);
      setScreen({ kind: 'menu' });
      setUsername(result.username);
    } catch {
      setLoginError('Invalid credentials. Please check your IBM i username and password.');
    }
  };

  const handleLogout = async () => {
    await authApi.logout();
    setUsername(null);
    setTables(null);
    setScreen({ kind: 'menu' });
  };

  const goHome = () => setScreen({ kind: 'menu' });

  if (!authChecked) {
    return (
      <Layout>
        <LoadingSpinner message="Loading..." />
      </Layout>
    );
  }

  if (!username) {
    return <LoginForm onLogin={handleLogin} error={loginError} />;
  }

  if (!tables) {
    return (
      <Layout username={username} onLogout={handleLogout}>
        {metaError ? <Alert variant="danger" message={metaError} onClose={loadMeta} /> : <LoadingSpinner />}
      </Layout>
    );
  }

  const tableDef = screen.kind === 'table' ? tables.find((t) => t.key === screen.key) : undefined;

  const title =
    screen.kind === 'table'
      ? tableDef?.label
      : screen.kind === 'orderEntry'
        ? 'Order Entry'
        : screen.kind === 'customerInquiry'
          ? 'Customer Inquiry'
          : screen.kind === 'productInquiry'
            ? 'Product Inquiry'
            : undefined;

  return (
    <Layout
      username={username}
      onLogout={handleLogout}
      onHome={screen.kind === 'menu' ? undefined : goHome}
      title={title}
      fluid={screen.kind === 'orderEntry'}
    >
      {screen.kind === 'menu' && <MainMenu username={username} tables={tables} onNavigate={setScreen} />}

      {screen.kind === 'table' && tableDef && (
        // key forces a fresh component (and state) per table
        <TableMaintenance key={tableDef.key} def={tableDef} />
      )}

      {screen.kind === 'orderEntry' && (
        <OrderEntry initialCustomerId={screen.customerId} onNavigate={setScreen} />
      )}

      {screen.kind === 'customerInquiry' && (
        <CustomerInquiry initialCustomerId={screen.customerId} onNavigate={setScreen} />
      )}

      {screen.kind === 'productInquiry' && <ProductInquiry />}
    </Layout>
  );
}
