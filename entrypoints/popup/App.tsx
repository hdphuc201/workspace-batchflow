import { useState } from 'react';

type ChromeSidePanelApi = {
  open?: (options?: { windowId?: number }) => Promise<void> | void;
};

type ChromeWindowsApi = {
  WINDOW_ID_CURRENT?: number;
};

type ChromeWithSidePanel = {
  sidePanel?: ChromeSidePanelApi;
  windows?: ChromeWindowsApi;
};

function getChromeApi() {
  return (globalThis as typeof globalThis & { chrome?: ChromeWithSidePanel })
    .chrome;
}

function App() {
  const [status, setStatus] = useState(
    'Use the side panel for the main Workspace BatchFlow experience.',
  );

  async function openSidePanel() {
    const chromeApi = getChromeApi();
    const sidePanel = chromeApi?.sidePanel;

    if (!sidePanel?.open) {
      setStatus('Side panel API is not available in this environment.');
      return;
    }

    try {
      await sidePanel.open({
        windowId: chromeApi?.windows?.WINDOW_ID_CURRENT ?? -2,
      });
      setStatus('Opening the side panel.');
    } catch {
      setStatus('Open the side panel from Chrome when it is available.');
    }
  }

  return (
    <main className="popup-shell">
      <h1>Workspace BatchFlow</h1>
      <p>{status}</p>
      <button type="button" onClick={openSidePanel}>
        Open side panel
      </button>
    </main>
  );
}

export default App;
