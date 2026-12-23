# Tagcontext | Preserve the scope of rich text

{"id":"tagcontext","compare":["tag","scope"],"severity":"review"}

Keep tag nesting and the enclosing tag path for each interpolated value. A label that moved outside a link can still be visible while losing its click target. Compare tag paths, not word order. Review changes with the UI owner. Even matching paths cannot tell you whether the literal words inside the link are appropriate.
