import { DatePipe } from '@angular/common'
import { Component, OnDestroy, OnInit, inject } from '@angular/core'
import { ActivatedRoute } from '@angular/router'
import { NgbModal } from '@ng-bootstrap/ng-bootstrap'
import { NgxBootstrapIconsModule } from 'ngx-bootstrap-icons'
import { Subject, first, takeUntil } from 'rxjs'
import { DriveAccount } from 'src/app/data/drive-account'
import { DriveFile } from 'src/app/data/drive-file'
import { SETTINGS_KEYS } from 'src/app/data/ui-settings'
import { DriveAccountService } from 'src/app/services/rest/drive-account.service'
import { DriveFileService } from 'src/app/services/rest/drive-file.service'
import { SettingsService } from 'src/app/services/settings.service'
import { ToastService } from 'src/app/services/toast.service'
import { ConfirmDialogComponent } from '../../common/confirm-dialog/confirm-dialog.component'
import { PageHeaderComponent } from '../../common/page-header/page-header.component'
import { ComponentWithPermissions } from '../../with-permissions/with-permissions.component'

interface DriveFolder {
  id: string
  name: string
  count: number
}

@Component({
  selector: 'pngx-drive',
  templateUrl: './drive.component.html',
  styleUrls: ['./drive.component.scss'],
  imports: [
    DatePipe,
    PageHeaderComponent,
    NgxBootstrapIconsModule,
  ],
})
export class DriveComponent
  extends ComponentWithPermissions
  implements OnInit, OnDestroy
{
  private readonly driveAccountService = inject(DriveAccountService)
  private readonly driveFileService = inject(DriveFileService)
  private toastService = inject(ToastService)
  private modalService = inject(NgbModal)
  private settingsService = inject(SettingsService)
  private route = inject(ActivatedRoute)

  accounts: DriveAccount[] = []
  private _allFiles: DriveFile[] = []
  selectedFolderId: string | null = null
  loadingAccounts = true
  loadingFiles = false
  syncing: Set<number> = new Set()

  unsubscribeNotifier: Subject<any> = new Subject()

  get driveOAuthUrl(): string {
    return this.settingsService.get(SETTINGS_KEYS.GOOGLE_DRIVE_OAUTH_URL)
  }

  get folders(): DriveFolder[] {
    const map = new Map<string, DriveFolder>()
    for (const f of this._allFiles) {
      if (!f.folder_id) continue
      if (!map.has(f.folder_id)) {
        map.set(f.folder_id, { id: f.folder_id, name: f.folder_name || f.folder_id, count: 0 })
      }
      map.get(f.folder_id).count++
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name))
  }

  get files(): DriveFile[] {
    if (this.selectedFolderId === null) return this._allFiles
    return this._allFiles.filter(f => f.folder_id === this.selectedFolderId)
  }

  get rootFiles(): DriveFile[] {
    return this._allFiles.filter(f => !f.folder_id)
  }

  ngOnInit(): void {
    this.loadAccounts()
    this.route.queryParamMap.pipe(takeUntil(this.unsubscribeNotifier)).subscribe((params) => {
      if (params.get('drive_oauth_success') === '1') {
        this.toastService.showInfo($localize`Google Drive connected successfully`)
        this.loadAccounts()
      } else if (params.get('drive_oauth_success') === '0') {
        this.toastService.showError($localize`Google Drive connection failed`)
      }
    })
  }

  ngOnDestroy() {
    this.unsubscribeNotifier.next(true)
  }

  loadAccounts() {
    this.loadingAccounts = true
    this.driveAccountService
      .listAll()
      .pipe(first(), takeUntil(this.unsubscribeNotifier))
      .subscribe({
        next: (r) => {
          this.accounts = r.results
          this.loadingAccounts = false
          if (this.accounts.length > 0) this.loadFiles()
        },
        error: (e) => {
          this.toastService.showError($localize`Error loading Drive accounts`, e)
          this.loadingAccounts = false
        },
      })
  }

  loadFiles() {
    this.loadingFiles = true
    this.driveFileService.clearCache()
    this.driveFileService
      .listAll()
      .pipe(first(), takeUntil(this.unsubscribeNotifier))
      .subscribe({
        next: (r) => {
          this._allFiles = r.results
          this.loadingFiles = false
        },
        error: (e) => {
          this.toastService.showError($localize`Error loading Drive files`, e)
          this.loadingFiles = false
        },
      })
  }

  selectFolder(folderId: string | null) {
    this.selectedFolderId = folderId
  }

  syncAccount(account: DriveAccount) {
    this.syncing.add(account.id)
    this.driveAccountService.syncAccount(account).subscribe({
      next: () => {
        this.toastService.showInfo($localize`Sync started for "${account.name}". Refreshing in a moment…`)
        this.syncing.delete(account.id)
        setTimeout(() => this.loadFiles(), 4000)
      },
      error: (e) => {
        this.toastService.showError($localize`Error starting sync`, e)
        this.syncing.delete(account.id)
      },
    })
  }

  disconnectAccount(account: DriveAccount) {
    const modal = this.modalService.open(ConfirmDialogComponent, { backdrop: 'static' })
    modal.componentInstance.title = $localize`Disconnect Drive account`
    modal.componentInstance.messageBold = $localize`This will remove "${account.name}" and all its indexed files.`
    modal.componentInstance.message = $localize`Your files in Google Drive will not be affected.`
    modal.componentInstance.btnClass = 'btn-danger'
    modal.componentInstance.btnCaption = $localize`Disconnect`
    modal.componentInstance.confirmClicked.subscribe(() => {
      modal.componentInstance.buttonsEnabled = false
      this.driveAccountService.delete(account).subscribe({
        next: () => {
          modal.close()
          this.toastService.showInfo($localize`Disconnected "${account.name}"`)
          this._allFiles = []
          this.selectedFolderId = null
          this.loadAccounts()
        },
        error: (e) => {
          this.toastService.showError($localize`Error disconnecting account`, e)
        },
      })
    })
  }

  downloadFile(file: DriveFile) {
    this.driveFileService.downloadFile(file).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = file.name
        a.click()
        URL.revokeObjectURL(url)
      },
      error: (e) => {
        this.toastService.showError($localize`Error downloading "${file.name}"`, e)
      },
    })
  }

  formatBytes(bytes: number | null): string {
    if (bytes == null) return '—'
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
    return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`
  }
}
