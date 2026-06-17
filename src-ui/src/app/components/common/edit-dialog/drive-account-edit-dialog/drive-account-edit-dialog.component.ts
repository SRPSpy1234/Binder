import { Component, inject } from '@angular/core'
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule } from '@angular/forms'
import { EditDialogComponent } from 'src/app/components/common/edit-dialog/edit-dialog.component'
import { DriveAccount } from 'src/app/data/drive-account'
import { DriveAccountService } from 'src/app/services/rest/drive-account.service'
import { UserService } from 'src/app/services/rest/user.service'
import { SettingsService } from 'src/app/services/settings.service'
import { TextComponent } from '../../input/text/text.component'

@Component({
  selector: 'pngx-drive-account-edit-dialog',
  templateUrl: './drive-account-edit-dialog.component.html',
  styleUrls: ['./drive-account-edit-dialog.component.scss'],
  imports: [TextComponent, FormsModule, ReactiveFormsModule],
})
export class DriveAccountEditDialogComponent extends EditDialogComponent<DriveAccount> {
  constructor() {
    super()
    this.service = inject(DriveAccountService)
    this.userService = inject(UserService)
    this.settingsService = inject(SettingsService)
  }

  getCreateTitle() {
    return $localize`Create new Drive account`
  }

  getEditTitle() {
    return $localize`Edit Drive account`
  }

  getForm(): FormGroup {
    return new FormGroup({
      name: new FormControl(null),
    })
  }
}
