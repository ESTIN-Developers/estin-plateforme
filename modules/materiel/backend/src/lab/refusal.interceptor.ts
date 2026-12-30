import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiException } from '@estin/shell-nest';
import { catchError, from, switchMap, throwError, type Observable } from 'rxjs';
import type { JournalAction } from '../journal/journal-actions.js';
import { JournalService } from '../journal/journal.service.js';
import type { LabRequest } from './lab-role.guard.js';

/**
 * Refus métier (409) et de portée (403) inscrits au journal, après l'annulation de la transaction
 * qui les a levés. Une erreur de saisie (422) n'est pas une action refusée.
 */
@Injectable()
export class RefusalInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly journal: JournalService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((error: unknown) => {
        const request = context.switchToHttp().getRequest<LabRequest>();
        if (
          !(error instanceof ApiException) ||
          ![403, 409].includes(error.getStatus()) ||
          !request.labMember
        ) {
          return throwError(() => error);
        }
        const action =
          this.reflector.get<JournalAction>('materiel:action', context.getHandler()) ?? 'page.view';
        return from(
          this.journal.refused(request.labMember.personId, action, request, error.body.code),
        ).pipe(switchMap(() => throwError(() => error)));
      }),
    );
  }
}
