import { Injectable } from '@angular/core'
import { Observable } from 'rxjs'
import { environment } from 'src/environments/environment'
import { DriveFile } from 'src/app/data/drive-file'
import { AbstractPaperlessService } from './abstract-paperless-service'

@Injectable({ providedIn: 'root' })
export class DriveFileService extends AbstractPaperlessService<DriveFile> {
  constructor() {
    super()
    this.resourceName = 'drive_files'
  }

  downloadFile(file: DriveFile): Observable<Blob> {
    return this.http.get(
      `${environment.apiBaseUrl}drive_files/${file.id}/download/`,
      { responseType: 'blob' }
    )
  }
}
