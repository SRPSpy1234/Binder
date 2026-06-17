import { CommonModule } from '@angular/common'
import { Component } from '@angular/core'
import { PageHeaderComponent } from '../../common/page-header/page-header.component'

@Component({
  selector: 'pngx-about',
  templateUrl: './about.component.html',
  styleUrls: ['./about.component.scss'],
  imports: [CommonModule, PageHeaderComponent],
})
export class AboutComponent {
  // Update this to the public URL where the full corresponding source code
  // (this app, including any modifications to paperless-ngx) is published.
  // GPLv3 requires this to be a real, working link.
  sourceCodeUrl = 'https://github.com/REPLACE_ME/binder'
}
