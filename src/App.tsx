import React from 'react';
import { AppShell } from './components/common/AppShell';
import { TrackDetailsDrawer } from './components/tracks/TrackDetailsDrawer';
import { VaultProvider, useVault } from './contexts/VaultContext';
import { Dashboard } from './pages/Dashboard';
import { DownloadQueue } from './pages/DownloadQueue';
import { Downloads } from './pages/Downloads';
import { Favorites } from './pages/Favorites';
import { ImportPlaylist } from './pages/ImportPlaylist';
import { MyPlaylists } from './pages/MyPlaylists';
import { Settings } from './pages/Settings';
import { TrackExplorer } from './pages/TrackExplorer';

function WorkspaceRouter() {
  const { activeTab } = useVault();

  return (
    <AppShell>
      {activeTab === 'dashboard' && <Dashboard />}
      {activeTab === 'import' && <ImportPlaylist />}
      {activeTab === 'playlists' && <MyPlaylists />}
      {activeTab === 'explorer' && <TrackExplorer />}
      {activeTab === 'downloads' && <Downloads />}
      {activeTab === 'queue' && <DownloadQueue />}
      {activeTab === 'favorites' && <Favorites />}
      {activeTab === 'settings' && <Settings />}
      <TrackDetailsDrawer />
    </AppShell>
  );
}

export default function App() {
  return (
    <VaultProvider>
      <WorkspaceRouter />
    </VaultProvider>
  );
}
