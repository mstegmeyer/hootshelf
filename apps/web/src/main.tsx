import "@fontsource-variable/literata";
import "./styles.css";
import "./i18n";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { NotFoundPage, RouteError } from "./components/shell/error-states";
import { coverArrives, coverDeparts } from "./features/books/travelling-cover";
import { recordWay } from "./lib/came-from";
import {
  allowInterruptions,
  pageArrives,
  pageDeparts,
  transitionTypes,
  watchBrowserTransitions,
} from "./lib/page-transition";
import { createAppQueryClient } from "./lib/query-client";
import { queryKeys } from "./lib/query-keys";
import { loginRedirectSearch } from "./lib/redirect";
import { clearUserStorage } from "./lib/storage";
import { routeTree } from "./routeTree.gen";

let handlingUnauthorized = false;

const queryClient = createAppQueryClient(() => {
  const { pathname, href } = router.state.location;
  if (handlingUnauthorized || pathname === "/login" || pathname === "/setup") {
    return;
  }
  handlingUnauthorized = true;
  clearUserStorage();
  queryClient.setQueryData(queryKeys.session, null);
  queryClient.removeQueries({
    predicate: (query) =>
      query.queryKey[0] !== queryKeys.instance[0] &&
      query.queryKey[0] !== queryKeys.session[0],
  });
  void router
    .navigate({
      to: "/login",
      search: loginRedirectSearch(href),
      replace: true,
    })
    .finally(() => {
      handlingUnauthorized = false;
    });
});

const wasShownByBrowser = watchBrowserTransitions();
allowInterruptions();

const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: "intent",
  scrollRestoration: true,
  defaultErrorComponent: RouteError,
  defaultNotFoundComponent: NotFoundPage,
  defaultViewTransition: {
    types: ({ fromLocation, toLocation, pathChanged }) => {
      const types = transitionTypes({ pathChanged }, wasShownByBrowser());
      // The first page has none before it that it could fade from.
      if (!fromLocation || !types) return false;
      pageDeparts();
      coverDeparts(fromLocation.pathname, toLocation.pathname);
      return types;
    },
  },
});

// For the way back that a book's page offers.
router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation }) => {
  const step = ({ pathname, state }: typeof toLocation) => ({
    pathname,
    index: state.__TSR_index,
  });
  recordWay(fromLocation && step(fromLocation), step(toLocation));
});

// After the router's own listener, which restores the scroll position.
router.subscribe("onRendered", () => {
  pageArrives();
  coverArrives();
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

// The "Get started" card of before is gone.
localStorage.removeItem("library.gettingStarted");

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
}
