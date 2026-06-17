import { Injectable } from '@angular/core'
import { tap } from 'rxjs/operators'
import { DriveRule } from 'src/app/data/drive-rule'
import { AbstractPaperlessService } from './abstract-paperless-service'

@Injectable({
  providedIn: 'root',
})
export class DriveRuleService extends AbstractPaperlessService<DriveRule> {
  private driveRules: DriveRule[] = []

  constructor() {
    super()
    this.resourceName = 'drive_rules'
  }

  private reload() {
    this._loading = true
    this.listAll().subscribe((r) => {
      this.driveRules = r.results
      this._loading = false
    })
  }

  get allRules() {
    return this.driveRules
  }

  create(o: DriveRule) {
    return super.create(o).pipe(tap(() => this.reload()))
  }

  update(o: DriveRule) {
    return super.update(o).pipe(tap(() => this.reload()))
  }

  delete(o: DriveRule) {
    return super.delete(o).pipe(tap(() => this.reload()))
  }
}
