// The painted card that covers the game while the next place is being built. Its picture
// stays long enough to be looked at, and any key or a tap goes on once there is nothing
// left to wait for. Whatever that key or tap does in the game, it does not do it now.
export const PICTURE_SECONDS = 4;

// These have a meaning of their own, and are no answer to the card.
const NO_ANSWER = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab', 'Escape']);
const isAnswer = ({ key, ctrlKey, metaKey, altKey }) => !ctrlKey && !metaKey && !altKey && !NO_ANSWER.has(key) && !/^F\d+$/.test(key);

// `image` shows the picture, and `input` is where keys and taps come in first.
export function createStoryPicture({
  image, input, now = () => performance.now(), wait = (run, milliseconds) => setTimeout(run, milliseconds),
}) {
  // When this picture came up, or null while it is still on its way.
  let shownAt = image.complete && image.naturalWidth > 0 ? now() : null;
  let isLost = false;
  let onShown = () => {};
  image.addEventListener('load', () => {
    shownAt = now();
    image.style.visibility = '';
    onShown();
  });
  image.addEventListener('error', () => {
    isLost = true;
    onShown();
  });

  return {
    // Until a new picture is there, nothing shows, rather than the one before it.
    show(src) {
      if (image.getAttribute('src') === src && !isLost) {
        if (shownAt !== null) shownAt = now();
        return;
      }
      shownAt = null;
      isLost = false;
      image.style.visibility = 'hidden';
      image.src = src;
    },
    // Until it has been seen for long enough, or somebody goes on. A picture that never
    // comes keeps nobody waiting for longer than one that does.
    stay() {
      return new Promise((resolve) => {
        let answer = null;
        let isOver = false;
        const giveUp = now() + PICTURE_SECONDS * 1000;
        const swallow = (event) => {
          event.stopImmediatePropagation();
          event.preventDefault();
        };
        const onKeyDown = (event) => {
          if (!isAnswer(event)) return;
          swallow(event);
          // Whoever was still holding it down has not answered yet.
          if (!event.repeat) answer ??= event.code;
        };
        // Its release goes on to the game, which may have seen it go down before.
        const onKeyUp = (event) => { if (answer !== null && event.code === answer) goOn(); };
        const onPointerDown = (event) => {
          swallow(event);
          answer ??= 'pointer';
        };
        const onPointerUp = (event) => {
          swallow(event);
          // The click that belongs to it is still to come.
          if (answer === 'pointer') wait(goOn, 60);
        };
        const heard = [['keydown', onKeyDown], ['keyup', onKeyUp], ['pointerdown', onPointerDown], ['pointerup', onPointerUp], ['click', swallow]];
        function goOn() {
          if (isOver) return;
          isOver = true;
          onShown = () => {};
          for (const [type, listener] of heard) input.removeEventListener(type, listener, { capture: true });
          resolve();
        }
        function check() {
          if (isOver) return;
          const until = shownAt === null ? giveUp : shownAt + PICTURE_SECONDS * 1000;
          const left = isLost ? 0 : until - now();
          if (left > 0) wait(check, left);
          else goOn();
        }
        for (const [type, listener] of heard) input.addEventListener(type, listener, { capture: true });
        onShown = check;
        check();
      });
    },
  };
}
