/**
 * What takes the place of the page when it calls notFound(): nothing, because the layout has already drawn the 404
 * (NotFoundView). The file must stay: without it Next.js shows its own English 404 in place of the whole layout.
 */
export default function NotFound(): null {
  return null
}
