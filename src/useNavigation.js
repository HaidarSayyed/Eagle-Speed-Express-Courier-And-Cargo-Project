import { useEffect, useRef } from "react";

// Keep screen data in memory. Browser history holds only an opaque position.
export default function useNavigation(snapshot, restore) {
  const stack = useRef([]);
  const index = useRef(0);
  const current = useRef();
  current.current = { snapshot, restore };
  const group = useRef(null);
  function remember() {
    stack.current[index.current] = {
      ...current.current.snapshot,
      scroll: window.scrollY,
    };
  }
  function reset(url = location.href) {
    group.current = crypto.randomUUID();
    stack.current = [];
    index.current = 0;
    history.replaceState({ group: group.current, index: 0 }, "", url);
  }
  function push(url = location.href) {
    remember();
    stack.current.length = index.current + 1;
    index.current++;
    history.pushState({ group: group.current, index: index.current }, "", url);
  }
  useEffect(() => {
    reset();
    const previous = history.scrollRestoration;
    history.scrollRestoration = "manual";
    function pop({ state }) {
      if (state?.group !== group.current || !stack.current[state.index]) {
        location.reload();
        return;
      }
      remember();
      index.current = state.index;
      const screen = stack.current[index.current];
      current.current.restore(screen);
      requestAnimationFrame(() => window.scrollTo(0, screen.scroll));
    }
    window.addEventListener("popstate", pop);
    return () => {
      history.scrollRestoration = previous;
      window.removeEventListener("popstate", pop);
    };
  }, []);
  return {
    push,
    reset,
    back(fallback) {
      if (index.current) history.back();
      else fallback();
    },
  };
}
