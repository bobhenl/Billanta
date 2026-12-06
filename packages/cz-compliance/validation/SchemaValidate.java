// Validates XML documents against a single XSD file with the JDK's own
// validator (used for FatturaPA, whose schema is one file plus xmldsig).
//
// Run as a single-file source program (JDK 11+):
//   java SchemaValidate.java <schema.xsd> <document.xml>...
// Prints one tab-separated line per problem: file, line, message.
import java.io.File;
import javax.xml.XMLConstants;
import javax.xml.transform.stream.StreamSource;
import javax.xml.validation.Schema;
import javax.xml.validation.SchemaFactory;
import javax.xml.validation.Validator;
import org.xml.sax.ErrorHandler;
import org.xml.sax.SAXParseException;

public class SchemaValidate {
  public static void main(String[] args) throws Exception {
    SchemaFactory factory = SchemaFactory.newInstance(XMLConstants.W3C_XML_SCHEMA_NS_URI);
    Schema schema = factory.newSchema(new File(args[0]));
    for (int i = 1; i < args.length; i++) {
      File file = new File(args[i]);
      String name = file.getName();
      Validator validator = schema.newValidator();
      validator.setErrorHandler(new ErrorHandler() {
        public void warning(SAXParseException e) {}
        public void error(SAXParseException e) { report(name, e); }
        public void fatalError(SAXParseException e) { report(name, e); }
      });
      try {
        validator.validate(new StreamSource(file));
      } catch (SAXParseException e) {
        // Already reported through the handler.
      }
    }
  }

  static void report(String name, SAXParseException e) {
    System.out.println(name + "\t" + e.getLineNumber() + ":" + e.getColumnNumber() + "\t" + e.getMessage());
  }
}
