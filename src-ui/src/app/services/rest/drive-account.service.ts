import { Injectable } from '@angular/core'
import { tap } from 'rxjs/operators'
import { DriveAccount } from 'src/app/data/drive-account'
import { AbstractPaperlessService } from './abstract-paperless-service'

@Injectable({
  providedIn: 'root',
})
export class DriveAccountService extends AbstractPaperlessService<DriveAccount> {
  private driveAccounts: DriveAccount[] = []

  constructor() {
    super()
    this.resourceName = 'drive_accounts'
  }

  private reload() {
    this._loading = true
    this.listAll().subscribe((r) => {
      this.driveAccounts = r.results
      this._loading = false
    })
  }

  get allAccounts() {
    return this.driveAccounts
  }

  create(o: DriveAccount) {
    return super.create(o).pipe(tap(() => this.reload()))
  }

  update(o: DriveAccount) {
    return super.update(o).pipe(tap(() => this.reload()))
  }

  delete(o: DriveAccount) {
    return super.delete(o).pipe(tap(() => this.reload()))
  }

  syncAccount(account: DriveAccount) {
    return this.http.post(this.getResourceUrl(account.id, 'sync'), {})
  }
}
