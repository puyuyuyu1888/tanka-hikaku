import { createRoot } from 'react-dom/client';
import { App } from './App';
import { registerServiceWorker } from './update';
import './styles.css';

createRoot(document.getElementById('root')!).render(<App />);
registerServiceWorker().catch(error => console.warn('オフライン用の準備ができませんでした。', error));
