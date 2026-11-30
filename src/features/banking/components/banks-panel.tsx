import { useQuery } from '@tanstack/react-query';
import { Landmark, Plus } from 'lucide-react';
import { useState } from 'react';
import { EmptyState } from '@/components/shared/empty-state';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  bankingApi,
  bankingKeys,
  type Bank,
  type BankSpace,
} from '@/features/banking/api/banking-api';
import { BankDialog } from '@/features/banking/components/banking-dialogs';
import { fr } from '@/lib/i18n/fr';

/*
 * Banques partenaires (F-BNK-04) : pour un CGA, les banques sous convention réseau en lecture et ses
 * partenaires locaux, éditables ; pour le CNCGA, les banques sous convention réseau. Le bloc `can` de
 * chaque banque dit qui peut la modifier.
 */
const labels = fr.banking.banks;

export function BanksPanel({ space }: { space: BankSpace }) {
  const query = useQuery({
    queryKey: bankingKeys.banks(space),
    queryFn: () => bankingApi.banks(space),
  });
  const [editing, setEditing] = useState<Bank | null | undefined>(undefined);
  const network = space === 'network';

  let body;

  if (query.isPending) {
    body = <Skeleton className="h-24 w-full" />;
  } else if (query.isError) {
    body = (
      <Banner
        tone="danger"
        action={
          <Button variant="secondary" size="sm" onClick={() => void query.refetch()}>
            {fr.common.retry}
          </Button>
        }
      >
        {labels.loadError}
      </Banner>
    );
  } else if (query.data.length === 0) {
    body = <EmptyState icon={Landmark}>{labels.empty}</EmptyState>;
  } else {
    body = (
      <ul
        aria-label={network ? labels.networkTitle : labels.title}
        className="divide-y divide-border"
      >
        {query.data.map((bank) => (
          <li key={bank.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
            <span className="grid gap-0.5">
              <span className="font-semibold">{bank.name}</span>
              <span className="text-note text-muted">
                {[
                  bank.scope === 'network' ? labels.network : labels.local,
                  bank.agreement_status_label,
                  bank.active ? null : labels.inactive,
                ]
                  .filter((part) => part !== null)
                  .join(' · ')}
              </span>
              {bank.offers !== null ? <span className="text-note">{bank.offers}</span> : null}
            </span>
            {bank.can.update ? (
              <Button
                variant="secondary"
                size="sm"
                aria-label={`${labels.edit} : ${bank.name}`}
                onClick={() => {
                  setEditing(bank);
                }}
              >
                {labels.edit}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <div className="grid gap-1">
          <CardTitle>{network ? labels.networkTitle : labels.title}</CardTitle>
          <p className="text-note text-muted">{network ? labels.networkIntro : labels.intro}</p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            setEditing(null);
          }}
        >
          <Plus aria-hidden="true" />
          {labels.add}
        </Button>
      </CardHeader>
      <CardContent>{body}</CardContent>
      {editing !== undefined ? (
        <BankDialog
          space={space}
          bank={editing}
          onClose={() => {
            setEditing(undefined);
          }}
        />
      ) : null}
    </Card>
  );
}
