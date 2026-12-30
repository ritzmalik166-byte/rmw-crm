/** Full RMW CRM logo. The lettering is navy, so dark mode has a white copy. Both load with the page, so switching never leaves a gap. */
export function Logo({ className = 'h-11' }) {
  return (
    <>
      <img src="/rmw-crm-logo.png" alt="RMW CRM, Ritz Media World" className={`${className} w-auto object-contain dark:hidden`} />
      <img src="/rmw-crm-logo-dark.png" alt="RMW CRM, Ritz Media World" className={`${className} hidden w-auto object-contain dark:block`} />
    </>
  );
}
