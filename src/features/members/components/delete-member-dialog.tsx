import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { fieldProps } from '@/components/ui/field-props';
import { FormField } from '@/components/ui/form-field';
import { Textarea } from '@/components/ui/textarea';
import { httpMembersApi, type Member } from '@/features/members/api/members-api';
import { memberKeys } from '@/features/members/api/queries';
import { ApiBusinessError } from '@/lib/api-errors';
import { showValidationErrors } from '@/lib/form-errors';
import { toastUnexpectedError } from '@/lib/http-error-toast';
import { fr } from '@/lib/i18n/fr';

/*
 * « Supprimer l'adhérent » (décision 0026) : un dossier validé, quel que soit son statut, avec un motif
 * obligatoire. Suppression logique côté serveur : le dossier quitte les listes, ses accès en ligne sont
 * désactivés, factures, paiements et documents restent conservés. Le brouillon garde sa propre fenêtre
 * (`DeleteDraftDialog`, RG-ADH-01).
 */
const text = fr.members.detail.deleteMemberDialog;
const required = fr.members.create.errors.required;

type Props = { member: Member; onClose: () => void; onDeleted: () => void };

export function DeleteMemberDialog({ member, onClose, onDeleted }: Props) {
  const queryClient = useQueryClient();
  const [conflict, setConflict] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<{ reason: string }>({ defaultValues: { reason: '' } });

  const submit = handleSubmit(async ({ reason }) => {
    if (reason.trim() === '') {
      setError('reason', { message: required });

      return;
    }

    setConflict(null);

    try {
      await httpMembersApi.remove(member.id, reason.trim());
      toast.success(text.done);
      // Les listes seulement : la fiche, encore affichée, n'existe plus (404).
      await queryClient.invalidateQueries({ queryKey: memberKeys.lists });
      onDeleted();
    } catch (error) {
      if (error instanceof ApiBusinessError) {
        setConflict(error.message);
      } else if (!showValidationErrors(error, setError, { reason: 'reason' })) {
        toastUnexpectedError(error);
      }
    }
  });

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      title={text.title}
      description={member.company_name}
      submitLabel={text.submit}
      submitting={isSubmitting}
      onSubmit={submit}
      conflict={conflict}
      effects={text.effects}
    >
      <FormField
        id="delete-member-reason"
        label={text.reason}
        required
        error={errors.reason?.message}
      >
        <Textarea
          {...fieldProps('delete-member-reason', errors.reason?.message)}
          aria-required
          {...register('reason')}
        />
      </FormField>
    </ConfirmDialog>
  );
}
