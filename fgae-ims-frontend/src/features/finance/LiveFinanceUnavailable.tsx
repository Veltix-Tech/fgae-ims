export function LiveFinanceUnavailable({
  title,
  body,
}: {
  title: string;
  body: string;
}) {
  return (
    <section
      className="workspace-page finance-page motion-enter"
      aria-labelledby="finance-unavailable-heading"
    >
      <div className="application-heading">
        <div>
          <h1 id="finance-unavailable-heading">{title}</h1>
          <p className="form-subtitle">{body}</p>
        </div>
      </div>
    </section>
  );
}
