import { createRoot } from 'react-dom/client';
import '@fontsource/saira-extra-condensed/500.css';
import '@fontsource/saira-extra-condensed/700.css';
import '@fontsource-variable/martian-mono';
import './styles.css';
import { App } from './App';
import { startConsent } from './consent';

startConsent();
createRoot(document.getElementById('root')!).render(<App />);
