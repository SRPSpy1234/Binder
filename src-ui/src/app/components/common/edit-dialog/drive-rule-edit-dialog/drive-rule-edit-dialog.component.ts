import { Component, inject } from '@angular/core'
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule } from '@angular/forms'
import { first } from 'rxjs'
import { EditDialogComponent } from 'src/app/components/common/edit-dialog/edit-dialog.component'
import { Correspondent } from 'src/app/data/correspondent'
import { DocumentType } from 'src/app/data/document-type'
import { DriveAccount } from 'src/app/data/drive-account'
import { DriveRule, DriveTitleOption } from 'src/app/data/drive-rule'
import { CorrespondentService } from 'src/app/services/rest/correspondent.service'
import { DocumentTypeService } from 'src/app/services/rest/document-type.service'
import { DriveAccountService } from 'src/app/services/rest/drive-account.service'
import { DriveRuleService } from 'src/app/services/rest/drive-rule.service'
import { UserService } from 'src/app/services/rest/user.service'
import { SettingsService } from 'src/app/services/settings.service'
import { CheckComponent } from '../../input/check/check.component'
import { SelectComponent } from '../../input/select/select.component'
import { SwitchComponent } from '../../input/switch/switch.component'
import { TagsComponent } from '../../input/tags/tags.component'
import { TextComponent } from '../../input/text/text.component'

const TITLE_OPTIONS = [
  { id: DriveTitleOption.FromFilename, name: $localize`Use file name as title` },
  { id: DriveTitleOption.None, name: $localize`Do not assign title from this rule` },
]

@Component({
  selector: 'pngx-drive-rule-edit-dialog',
  templateUrl: './drive-rule-edit-dialog.component.html',
  styleUrls: ['./drive-rule-edit-dialog.component.scss'],
  imports: [
    SelectComponent,
    TagsComponent,
    CheckComponent,
    TextComponent,
    SwitchComponent,
    FormsModule,
    ReactiveFormsModule,
  ],
})
export class DriveRuleEditDialogComponent extends EditDialogComponent<DriveRule> {
  private accountService: DriveAccountService
  private correspondentService: CorrespondentService
  private documentTypeService: DocumentTypeService

  accounts: DriveAccount[]
  correspondents: Correspondent[]
  documentTypes: DocumentType[]

  constructor() {
    super()
    this.service = inject(DriveRuleService)
    this.accountService = inject(DriveAccountService)
    this.correspondentService = inject(CorrespondentService)
    this.documentTypeService = inject(DocumentTypeService)
    this.userService = inject(UserService)
    this.settingsService = inject(SettingsService)

    this.accountService
      .listAll()
      .pipe(first())
      .subscribe((r) => (this.accounts = r.results))

    this.correspondentService
      .listAll()
      .pipe(first())
      .subscribe((r) => (this.correspondents = r.results))

    this.documentTypeService
      .listAll()
      .pipe(first())
      .subscribe((r) => (this.documentTypes = r.results))
  }

  getCreateTitle() {
    return $localize`Create new Drive rule`
  }

  getEditTitle() {
    return $localize`Edit Drive rule`
  }

  getForm(): FormGroup {
    return new FormGroup({
      name: new FormControl(null),
      account: new FormControl(null),
      enabled: new FormControl(true),
      folder_id: new FormControl(null),
      filter_filename_include: new FormControl(null),
      filter_filename_exclude: new FormControl(null),
      order: new FormControl(0),
      assign_title_from: new FormControl(DriveTitleOption.FromFilename),
      assign_tags: new FormControl([]),
      assign_document_type: new FormControl(null),
      assign_correspondent: new FormControl(null),
      assign_owner_from_rule: new FormControl(true),
    })
  }

  get titleOptions() {
    return TITLE_OPTIONS
  }
}
