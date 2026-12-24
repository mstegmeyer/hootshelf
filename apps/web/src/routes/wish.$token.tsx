import { createFileRoute } from "@tanstack/react-router";
import { WishPage } from "../features/wishlist/wish-page";

/** Outside `_app`: it needs no account. */
export const Route = createFileRoute("/wish/$token")({
  component: function SharedWishlist() {
    const { token } = Route.useParams();
    return <WishPage token={token} />;
  },
});
