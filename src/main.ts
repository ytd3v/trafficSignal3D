import './styles.css';
import { App } from './app/App';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;

// Let the loading screen paint before the (synchronous) scene build starts.
requestAnimationFrame(() =>
  setTimeout(() => {
    let app: App;
    try {
      app = new App(canvas, ui);
      (window as unknown as { app: App }).app = app; // handy for debugging in the console
    } catch (err) {
      console.error(err);
      document.querySelector('#loading p')!.textContent = 'Something went wrong while building the scene. Check the console.';
      return;
    }
    // wait (briefly) for the photo textures and sky so the first view isn't the placeholder look
    const done = () => document.getElementById('loading')?.classList.add('done');
    Promise.race([app.ready, new Promise((r) => setTimeout(r, 8000))]).then(done, done);
  }, 30),
);
