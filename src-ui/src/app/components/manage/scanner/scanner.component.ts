import { Component, inject } from '@angular/core'
import { NgxBootstrapIconsModule } from 'ngx-bootstrap-icons'
import { SETTINGS_KEYS } from 'src/app/data/ui-settings'
import { SettingsService } from 'src/app/services/settings.service'
import { ToastService } from 'src/app/services/toast.service'
import { PageHeaderComponent } from '../../common/page-header/page-header.component'

@Component({
  selector: 'pngx-scanner',
  templateUrl: './scanner.component.html',
  imports: [PageHeaderComponent, NgxBootstrapIconsModule],
})
export class ScannerComponent {
  private settingsService = inject(SettingsService)
  private toastService = inject(ToastService)

  get consumeDir(): string {
    return this.settingsService.get(SETTINGS_KEYS.CONSUMPTION_DIR) || ''
  }

  copyPath() {
    navigator.clipboard.writeText(this.consumeDir).then(() => {
      this.toastService.showInfo('Folder path copied to clipboard')
    })
  }
}
