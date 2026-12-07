import { ChevronRight } from 'lucide-react';

const terms = [
  { title: '1. Nature of service', body: 'Fincile provides an automated data reconciliation aid designed to identify potential discrepancies between Shopify store records and third-party payment processor data. Fincile is not a CPA firm, and this report does not constitute a formal financial audit, tax preparation, or legal advice.' },
  { title: '2. Accuracy of data', body: 'Our reconciliation engine relies entirely on the accuracy and completeness of the CSV exports provided by the user. Fincile is not liable for discrepancies caused by missing files, corrupted data, or non-standard gateway exports.' },
  { title: '3. Merchant responsibility', body: 'The Recoverable Impact and findings in this report are flags for further investigation. Merchants agree to manually verify all findings within their respective payment processor dashboards before taking action, including issuing refunds, disputing settlements, or adjusting tax filings.' },
  { title: '4. Limitation of liability', body: 'Fincile shall not be liable for any direct, indirect, or consequential financial losses, bank penalties, or operational costs resulting from actions taken based on this report. Liability is limited to fees paid for the specific audit service rendered.' },
];

export default function ServiceTerms() {
  return (
    <details className="group mt-14 border-t border-border pt-7">
      <summary className="flex cursor-pointer list-none items-center gap-2 font-medium text-muted-foreground transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
        <ChevronRight size={16} aria-hidden="true" className="transition-transform duration-300 group-open:rotate-90" />
        Service terms and revenue integrity disclaimer
      </summary>
      <div className="mt-6 grid gap-x-12 gap-y-7 md:grid-cols-2">
        {terms.map((t) => (
          <div key={t.title}>
            <h3 className="mb-1.5 text-[0.92rem] font-semibold">{t.title}</h3>
            <p className="text-[0.86rem] text-muted-foreground">{t.body}</p>
          </div>
        ))}
      </div>
    </details>
  );
}
