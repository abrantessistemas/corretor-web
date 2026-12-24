import { inject } from '@angular/core';
import { CanActivateFn } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';

export const authGuard: CanActivateFn = async () => {
  if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('isLoggedIn') === 'true') {
    return true;
  }

  const dialog = inject(MatDialog);
  const { LoginDialogComponent } = await import('./login-dialog');

  const isCompact = typeof window !== 'undefined' && window.innerWidth <= 540;
  const dialogRef = dialog.open(LoginDialogComponent, {
    disableClose: true,
    width: isCompact ? 'calc(100vw - 24px)' : '420px',
    maxWidth: '440px',
    panelClass: 'apple-login-dialog',
    restoreFocus: false
  });

  const result = await firstValueFrom(dialogRef.afterClosed());
  return Boolean(result);
};